'use strict';

function getAuthenticatedSenderName(user) {
    const senderName = String(user?.name ?? '').trim();
    if (!senderName) {
        const error = new Error('Authenticated sender identity is unavailable');
        error.code = 'SENDER_IDENTITY_UNAVAILABLE';
        throw error;
    }
    return senderName;
}

class MessagingService {
    constructor({ 
        chatRepository, 
        io, 
        uuid, 
        createNotification, 
        resolveSenderRole,
        normalizeConversation,
        normalizeMessage,
        normalizeAttachment,
        normalizeParticipant,
        buildConversationSummary,
        mapUnreadCounts
    }) {
        this.chatRepository = chatRepository;
        this.io = io;
        this.uuid = uuid;
        this.createNotification = createNotification;
        this.resolveSenderRole = resolveSenderRole;
        this.normalizeConversation = normalizeConversation;
        this.normalizeMessage = normalizeMessage;
        this.normalizeAttachment = normalizeAttachment;
        this.normalizeParticipant = normalizeParticipant;
        this.buildConversationSummary = buildConversationSummary;
        this.mapUnreadCounts = mapUnreadCounts;
    }

    async listBuyerConversations(buyerId) {
        const rows = await this.chatRepository.listBuyerConversations(buyerId);
        return { conversations: rows.map(this.normalizeConversation) };
    }

    async createConversation({ buyerId, sellerId, productId }) {
        const id = this.uuid();
        const conversation = await this.chatRepository.upsertConversation({ id, buyerId, sellerId, productId });
        return this.normalizeConversation(conversation);
    }

    async getBuyerMessages({ conversationId, buyerId }) {
        const conversation = await this.chatRepository.findBuyerConversation(conversationId, buyerId);
        if (!conversation) {
            const err = new Error('Conversation not found');
            err.status = 404;
            throw err;
        }
        const messages = await this.chatRepository.listBuyerConversationMessages(conversationId, buyerId);
        await this.chatRepository.markBuyerMessagesRead(conversationId, buyerId);
        return { messages: messages.map(this.normalizeMessage) };
    }

    async sendBuyerMessage({ conversationId, buyerId, content, user }) {
        const trimmedContent = String(content ?? '').trim();
        if (!trimmedContent) {
            const err = new Error('Message cannot be empty');
            err.status = 400;
            throw err;
        }
        const conversation = await this.chatRepository.findBuyerConversation(conversationId, buyerId);
        if (!conversation) {
            const err = new Error('Conversation not found');
            err.status = 404;
            throw err;
        }
        const senderName = getAuthenticatedSenderName(user);
        const id = this.uuid();
        const message = await this.chatRepository.createMessage({ id, conversationId, senderId: buyerId, content: trimmedContent });
        await this.chatRepository.touchConversation(conversationId);
        const normalizedMessage = this.normalizeMessage({
            ...message,
            sender_role: this.resolveSenderRole(user),
            sender_avatar_url: user.avatar_url,
            sender_name: senderName
        });
        this.io.to(`conv:${conversationId}`).emit('message:received', normalizedMessage);
        this.io.to(`user:${conversation.seller_id}`).emit('conversation:updated', { conversationId });
        try {
            await this.createNotification(conversation.seller_id, 'MESSAGE', 'New Message', `You have a new message from ${senderName}`);
        } catch (e) {
            // Ignore notification failure
        }
        return normalizedMessage;
    }

    async uploadAttachment({ conversationId, userId, user, buyerId, scope, file, uploadFile }) {
        const senderId = userId ?? buyerId;
        const senderRole = user ? this.resolveSenderRole(user) : 'buyer';
        const conversation = senderRole === 'seller'
            ? await this.chatRepository.findSellerConversation(conversationId, scope ?? senderId)
            : await this.chatRepository.findBuyerConversation(conversationId, senderId);
        if (!conversation) {
            const err = new Error('Conversation not found');
            err.status = 404;
            throw err;
        }
        let attachmentUrl;
        try {
            const key = `attachments/${conversationId}/${this.uuid()}`;
            attachmentUrl = await uploadFile(file.buffer, file.mimetype, key);
        } catch (e) {
            const err = new Error(
                e?.status === 503
                    ? 'Private file storage is unavailable; attachments are disabled.'
                    : 'Failed to upload file'
            );
            err.status = e?.status === 503 ? 503 : 500;
            throw err;
        }
        return {
            url: attachmentUrl,
            fileName: file.originalname,
            mimeType: file.mimetype,
            size: file.size,
            kind: String(file.mimetype || '').toLowerCase().startsWith('image/') ? 'image' : 'file'
        };
    }

    async editMessage({ messageId, userId, content }) {
        const message = await this.chatRepository.findMessageById(messageId);
        if (!message) {
            const err = new Error('Message not found');
            err.status = 404;
            throw err;
        }
        if (message.sender_id !== userId) {
            const err = new Error('Forbidden');
            err.status = 403;
            throw err;
        }
        const trimmedContent = String(content ?? '').trim();
        if (!trimmedContent) {
            const err = new Error('Message cannot be empty');
            err.status = 400;
            throw err;
        }
        await this.chatRepository.updateMessageContent(messageId, trimmedContent);
        const updatedMessage = await this.chatRepository.findMessageByIdWithSender(messageId);
        const normalizedMessage = this.normalizeMessage(updatedMessage);
        this.io.to(`conv:${message.conversation_id}`).emit('message:updated', normalizedMessage);
        this.io.to(`conv:${message.conversation_id}`).emit('message:edited', normalizedMessage);
        return updatedMessage;
    }

    async deleteMessage({ messageId, userId }) {
        const message = await this.chatRepository.findMessageById(messageId);
        if (!message) {
            const err = new Error('Message not found');
            err.status = 404;
            throw err;
        }
        if (message.sender_id !== userId) {
            const err = new Error('Forbidden');
            err.status = 403;
            throw err;
        }
        await this.chatRepository.softDeleteMessage(messageId);
        const deletedMessage = await this.chatRepository.findMessageByIdWithSender(messageId);
        const normalizedMessage = this.normalizeMessage(deletedMessage);
        this.io.to(`conv:${message.conversation_id}`).emit('message:deleted', normalizedMessage);
        return { success: true };
    }

    async listSellerConversations(scope) {
        const rows = await this.chatRepository.listSellerConversations(scope);
        return { conversations: rows.map(this.normalizeConversation) };
    }

    async getSellerMessages({ conversationId, sellerId, actorId }) {
        const actor = actorId ?? sellerId?.sellerId ?? sellerId;
        const conversation = await this.chatRepository.findSellerConversation(conversationId, sellerId);
        if (!conversation) {
            const err = new Error('Conversation not found');
            err.status = 404;
            throw err;
        }
        const messages = await this.chatRepository.listSellerConversationMessages(conversationId, actor);
        await this.chatRepository.markSellerMessagesRead(conversationId, actor);
        return { messages: messages.map(this.normalizeMessage) };
    }

    async sendSellerMessage({ conversationId, sellerId, actorId, content, user }) {
        const actor = actorId ?? sellerId?.sellerId ?? sellerId;
        const trimmedContent = String(content ?? '').trim();
        if (!trimmedContent) {
            const err = new Error('Message cannot be empty');
            err.status = 400;
            throw err;
        }
        const conversation = await this.chatRepository.findSellerConversation(conversationId, sellerId);
        if (!conversation) {
            const err = new Error('Conversation not found');
            err.status = 404;
            throw err;
        }
        const senderName = getAuthenticatedSenderName(user);
        const id = this.uuid();
        const message = await this.chatRepository.createMessage({ id, conversationId, senderId: actor, content: trimmedContent });
        await this.chatRepository.touchConversation(conversationId);
        const normalizedMessage = this.normalizeMessage({
            ...message,
            sender_role: this.resolveSenderRole(user),
            sender_avatar_url: user.avatar_url,
            sender_name: senderName
        });
        this.io.to(`conv:${conversationId}`).emit('message:received', normalizedMessage);
        this.io.to(`user:${conversation.buyer_id}`).emit('conversation:updated', { conversationId });
        try {
            await this.createNotification(
                conversation.buyer_id,
                'MESSAGE',
                'New Message',
                `You have a new message from ${senderName}`
            );
        } catch (e) {
            // A notification failure must not roll back a persisted message.
        }
        return normalizedMessage;
    }
}

module.exports = { MessagingService };
