'use strict';

const { ChatRepository } = require('../repositories/ChatRepository.cjs');
const { MessagingService } = require('../services/MessagingService.cjs');
const { ChatController } = require('../controllers/ChatController.cjs');
const { requireStoreHubFeatureReadiness: createStoreHubReadinessGuard } = require('../database/storeHubReadiness.cjs');
const { requireStoreHubFeatureReadiness } = require('../database/storeHubReadiness.cjs');
const { 
    normalizeConversation,
    normalizeMessage,
    normalizeAttachment,
    normalizeParticipant,
    buildConversationSummary,
    mapUnreadCounts
} = require('../utils/chatHelpers.cjs');

function registerChatRoutes(app, deps) {
    const {
        db,
        auth,
        requireBuyerAccount,
        requireSellerType,
        uuid,
        io,
        uploadFile,
        uploadSensitiveFile,
        messageAttachmentUpload,
        createNotification,
        formatError,
        resolveSenderRole
    } = deps;
    const storeHubMessagingReadiness = deps.requireStoreHubFeatureReadiness?.('SELLER_MESSAGING')
        ?? createStoreHubReadinessGuard(null, 'SELLER_MESSAGING');

    const chatRepository = new ChatRepository({ db });
    const messagingService = new MessagingService({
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
    });
    const chatController = new ChatController({ messagingService, formatError });

    const attachmentUpload = (req, res, next) => {
        // Conversation attachments are private user files. Keep the fallback
        // for isolated unit tests, but production composition must use the
        // fail-closed sensitive-storage adapter.
        req.uploadFile = uploadSensitiveFile ?? uploadFile;
        return messageAttachmentUpload.single('file')(req, res, next);
    };

    // Buyer routes
    app.get('/api/messages/conversations', auth, requireBuyerAccount, chatController.listBuyerConversations);
    app.post('/api/messages/conversations', auth, requireBuyerAccount, chatController.createConversation);
    app.get('/api/messages/conversations/:id', auth, requireBuyerAccount, chatController.getBuyerMessages);
    app.post('/api/messages/conversations/:id', auth, requireBuyerAccount, chatController.sendBuyerMessage);
    app.post('/api/messages/conversations/:id/attachments', auth, requireBuyerAccount, attachmentUpload, chatController.uploadAttachment);
    app.patch('/api/messages/:id', auth, chatController.editMessage);
    app.delete('/api/messages/:id', auth, chatController.deleteMessage);

    // Seller routes
    app.get('/api/seller/messages/conversations', auth, requireSellerType('business'), storeHubMessagingReadiness, chatController.listSellerConversations);
    app.get('/api/seller/messages/conversations/:id', auth, requireSellerType('business'), storeHubMessagingReadiness, chatController.getSellerMessages);
    app.post('/api/seller/messages/conversations/:id', auth, requireSellerType('business'), storeHubMessagingReadiness, chatController.sendSellerMessage);
    app.post('/api/seller/messages/conversations/:id/attachments', auth, requireSellerType('business'), storeHubMessagingReadiness, attachmentUpload, chatController.uploadAttachment);
}

module.exports = { registerChatRoutes };
