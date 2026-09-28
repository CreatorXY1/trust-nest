'use strict';

class ChatController {
    constructor({ messagingService, formatError }) {
        this.messagingService = messagingService;
        this.formatError = formatError;

        // Bind all handlers
        this.listBuyerConversations = this.listBuyerConversations.bind(this);
        this.createConversation = this.createConversation.bind(this);
        this.getBuyerMessages = this.getBuyerMessages.bind(this);
        this.sendBuyerMessage = this.sendBuyerMessage.bind(this);
        this.uploadAttachment = this.uploadAttachment.bind(this);
        this.editMessage = this.editMessage.bind(this);
        this.deleteMessage = this.deleteMessage.bind(this);
        this.listSellerConversations = this.listSellerConversations.bind(this);
        this.getSellerMessages = this.getSellerMessages.bind(this);
        this.sendSellerMessage = this.sendSellerMessage.bind(this);
    }

    async listBuyerConversations(req, res) {
        try {
            const result = await this.messagingService.listBuyerConversations(req.user.id);
            return res.json(result);
        } catch (err) {
            console.error('[ListBuyerConversations]', this.formatError(err));
            return res.status(500).json({ conversations: [] });
        }
    }

    async createConversation(req, res) {
        const { sellerId, productId } = req.body;
        if (!sellerId || !productId) {
            return res.status(400).json({ message: 'sellerId and productId required' });
        }
        try {
            const conversation = await this.messagingService.createConversation({
                buyerId: req.user.id,
                sellerId,
                productId
            });
            return res.status(201).json({ conversation });
        } catch (err) {
            console.error('[CreateConversation]', this.formatError(err));
            return res.status(500).json({ message: 'Server error' });
        }
    }

    async getBuyerMessages(req, res) {
        try {
            const result = await this.messagingService.getBuyerMessages({
                conversationId: req.params.id,
                buyerId: req.user.id
            });
            return res.json(result);
        } catch (err) {
            if (err.status) {
                return res.status(err.status).json({ message: err.message });
            }
            console.error('[GetBuyerMessages]', this.formatError(err));
            return res.status(500).json({ messages: [] });
        }
    }

    async sendBuyerMessage(req, res) {
        try {
            const message = await this.messagingService.sendBuyerMessage({
                conversationId: req.params.id,
                buyerId: req.user.id,
                content: req.body.content,
                user: req.user
            });
            return res.status(201).json({ message });
        } catch (err) {
            if (err.status) {
                return res.status(err.status).json({ message: err.message });
            }
            console.error('[SendBuyerMessage]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to send message' });
        }
    }

    async uploadAttachment(req, res) {
        if (!req.file) {
            return res.status(400).json({ message: 'No file uploaded' });
        }
        try {
            const message = await this.messagingService.uploadAttachment({
                conversationId: req.params.id,
                userId: req.storeHubContext ? req.user.id : (req.sellerResourceOwnerId ?? req.user.id),
                scope: req.storeHubContext ? { businessId: req.storeHubContext.businessId } : undefined,
                user: req.user,
                file: req.file,
                uploadFile: req.uploadFile
            });
            return res.status(201).json({ ...message, attachment: message });
        } catch (err) {
            if (err.status) {
                return res.status(err.status).json({ message: err.message });
            }
            console.error('[UploadAttachment]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to upload file' });
        }
    }

    async editMessage(req, res) {
        try {
            const message = await this.messagingService.editMessage({
                messageId: req.params.id,
                userId: req.user.id,
                content: req.body.content
            });
            return res.json({ message });
        } catch (err) {
            if (err.status) {
                return res.status(err.status).json({ message: err.message });
            }
            console.error('[EditMessage]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to edit message' });
        }
    }

    async deleteMessage(req, res) {
        try {
            const result = await this.messagingService.deleteMessage({
                messageId: req.params.id,
                userId: req.user.id
            });
            return res.json(result);
        } catch (err) {
            if (err.status) {
                return res.status(err.status).json({ message: err.message });
            }
            console.error('[DeleteMessage]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to delete message' });
        }
    }

    async listSellerConversations(req, res) {
        try {
            const result = await this.messagingService.listSellerConversations(req.storeHubContext
                ? { businessId: req.storeHubContext.businessId }
                : req.sellerResourceOwnerId ?? req.user.id);
            return res.json(result);
        } catch (err) {
            console.error('[ListSellerConversations]', this.formatError(err));
            return res.status(500).json({ conversations: [] });
        }
    }

    async getSellerMessages(req, res) {
        try {
            const result = await this.messagingService.getSellerMessages({
                conversationId: req.params.id,
                sellerId: req.storeHubContext
                    ? { businessId: req.storeHubContext.businessId }
                    : req.sellerResourceOwnerId ?? req.user.id,
                actorId: req.user.id,
            });
            return res.json(result);
        } catch (err) {
            if (err.status) {
                return res.status(err.status).json({ message: err.message });
            }
            console.error('[GetSellerMessages]', this.formatError(err));
            return res.status(500).json({ messages: [] });
        }
    }

    async sendSellerMessage(req, res) {
        try {
            const message = await this.messagingService.sendSellerMessage({
                conversationId: req.params.id,
                sellerId: req.storeHubContext
                    ? { businessId: req.storeHubContext.businessId }
                    : req.sellerResourceOwnerId ?? req.user.id,
                actorId: req.user.id,
                content: req.body.content,
                user: req.user
            });
            return res.status(201).json({ message });
        } catch (err) {
            if (err.status) {
                return res.status(err.status).json({ message: err.message });
            }
            console.error('[SendSellerMessage]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to send message' });
        }
    }
}

module.exports = { ChatController };
