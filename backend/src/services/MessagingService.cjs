'use strict';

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
        const id = this.uuid();
        const message = await this.chatRepository.createMessage({ id, conversationId, senderId: buyerId, content: trimmedContent });
        await this.chatRepository.touchConversation(conversationId);
        const normalizedMessage = this.normalizeMessage({
            ...message,
            sender_role: this.resolveSenderRole(user),
            sender_avatar_url: user.avatar_url,
            sender_name: user.name
        });
        this.io.to(`conv:${conversationId}`).emit('message:received', normalizedMessage);
        this.io.to(`user:${conversation.seller_id}`).emit('conversation:updated', { conversationId });
        try {
            await this.createNotification(conversation.seller_id, 'MESSAGE', 'New Message', `You have a new message from ${user.name}`);
        } catch (e) {
            // Ignore notification failure
        }
        return normalizedMessage;
    }

    async uploadAttachment({ conversationId, buyerId, file, uploadFile }) {
        const conversation = await this.chatRepository.findBuyerConversation(conversationId, buyerId);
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
            const err = new Error('Failed to upload file');
            err.status = 500;
            throw err;
        }
        const id = this.uuid();
        const message = await this.chatRepository.createAttachmentMessage({ id, conversationId, senderId: buyerId, attachmentUrl });
        await this.chatRepository.touchConversation(conversationId);
        const normalizedMessage = this.normalizeMessage({
            ...message,
            sender_role: 'buyer',
            sender_avatar_url: null,
            sender_name: null
        });
        this.io.to(`conv:${conversationId}`).emit('message:received', normalizedMessage);
        return normalizedMessage;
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

    async listSellerConversations(sellerId) {
        const rows = await this.chatRepository.listSellerConversations(sellerId);
        return { conversations: rows.map(this.normalizeConversation) };
    }

    async getSellerMessages({ conversationId, sellerId }) {
        const conversation = await this.chatRepository.findSellerConversation(conversationId, sellerId);
        if (!conversation) {
            const err = new Error('Conversation not found');
            err.status = 404;
            throw err;
        }
        const messages = await this.chatRepository.listSellerConversationMessages(conversationId, sellerId);
        await this.chatRepository.markSellerMessagesRead(conversationId, sellerId);
        return { messages: messages.map(this.normalizeMessage) };
    }

    async sendSellerMessage({ conversationId, sellerId, content, user }) {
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
        const id = this.uuid();
        const message = await this.chatRepository.createMessage({ id, conversationId, senderId: sellerId, content: trimmedContent });
        await this.chatRepository.touchConversation(conversationId);
        const normalizedMessage = this.normalizeMessage({
            ...message,
            sender_role: this.resolveSenderRole(user),
            sender_avatar_url: user.avatar_url,
            sender_name: user.name
        });
        this.io.to(`conv:${conversationId}`).emit('message:received', normalizedMessage);
        this.io.to(`user:${conversation.buyer_id}`).emit('conversation:updated', { conversationId });
        return normalizedMessage;
    }
}

module.exports = { MessagingService };