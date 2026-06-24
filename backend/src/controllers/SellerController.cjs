'use strict';

const { SellerServiceError } = require('../services/SellerService.cjs');

class SellerController {
    constructor({
        sellerService,
        formatError,
        mapDbError,
        productImageUpload,
        maxProductImages,
        mapProductPhotoUploadError,
        resolveSenderRole,
        io,
    }) {
        this.sellerService = sellerService;
        this.formatError = formatError;
        this.mapDbError = mapDbError;
        this.productImageUpload = productImageUpload;
        this.maxProductImages = maxProductImages;
        this.mapProductPhotoUploadError = mapProductPhotoUploadError;
        this.resolveSenderRole = resolveSenderRole;
        this.io = io;
    }

    activateSeller = async (req, res) => {
        try {
            return res.json(await this.sellerService.activateSeller(req.user.id));
        } catch (err) {
            if (err instanceof SellerServiceError && err.status === 404) return res.status(404).json({ message: err.message });
            console.error('[SellerActivate]', this.formatError(err));
            const mapped = this.mapDbError(err, 'Failed to activate seller account');
            return res.status(mapped.status).json({ message: mapped.message });
        }
    };

    getDashboard = async (req, res) => {
        try {
            return res.json(await this.sellerService.getDashboard(req.user.id, req.query));
        } catch (err) {
            console.error('[SellerDashboard]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to load seller dashboard' });
        }
    };

    listProducts = async (req, res) => {
        try {
            return res.json(await this.sellerService.listProducts(req.user.id));
        } catch (err) {
            console.error('[SellerProductsList]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to load seller products' });
        }
    };

    uploadProductPhotos = async (req, res) => {
        this.productImageUpload.array('files', this.maxProductImages)(req, res, async (err) => {
            if (err) {
                return res.status(400).json({ message: this.mapProductPhotoUploadError(err) });
            }

            const files = Array.isArray(req.files) ? req.files : [];
            if (!files.length) {
                return res.status(400).json({ message: 'No photo files uploaded' });
            }
            if (files.length > this.maxProductImages) {
                return res.status(400).json({ message: `You can upload up to ${this.maxProductImages} photos per listing.` });
            }

            try {
                return res.json(await this.sellerService.uploadProductPhotos({
                    files,
                    userId: req.user.id,
                    scope: 'business',
                }));
            } catch (uploadErr) {
                console.error('[ProductPhotoUpload]', this.formatError(uploadErr));
                return res.status(500).json({ message: 'Failed to upload product photos' });
            }
        });
    };

    createProduct = async (req, res) => {
        try {
            return res.status(201).json(await this.sellerService.createProduct({
                sellerId: req.user.id,
                user: req.user,
                body: req.body,
            }));
        } catch (err) {
            if (err instanceof SellerServiceError && err.status === 400) return res.status(400).json({ message: err.message });
            console.error('[SellerProductsCreate]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to create product' });
        }
    };

    updateProduct = async (req, res) => {
        try {
            return res.json(await this.sellerService.updateProduct({
                productId: req.params.id,
                sellerId: req.user.id,
                user: req.user,
                body: req.body,
            }));
        } catch (err) {
            if (err instanceof SellerServiceError && err.status === 404) return res.status(404).json({ message: err.message });
            if (err instanceof SellerServiceError && err.status === 400) return res.status(400).json({ message: err.message });
            console.error('[SellerProductsUpdate]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to update product' });
        }
    };

    updateProductActive = async (req, res) => {
        try {
            return res.json(await this.sellerService.updateProductActive({
                productId: req.params.id,
                sellerId: req.user.id,
                isActive: req.body?.isActive,
            }));
        } catch (err) {
            if (err instanceof SellerServiceError && err.status === 404) return res.status(404).json({ message: err.message });
            console.error('[SellerProductsActive]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to update product visibility' });
        }
    };

    archiveProduct = async (req, res) => {
        try {
            return res.json(await this.sellerService.archiveProduct({
                productId: req.params.id,
                sellerId: req.user.id,
            }));
        } catch (err) {
            if (err instanceof SellerServiceError && err.status === 404) return res.status(404).json({ message: err.message });
            console.error('[SellerProductsArchive]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to archive product' });
        }
    };

    restoreProduct = async (req, res) => {
        try {
            return res.json(await this.sellerService.restoreProduct({
                productId: req.params.id,
                sellerId: req.user.id,
            }));
        } catch (err) {
            if (err instanceof SellerServiceError && err.status === 404) return res.status(404).json({ message: err.message });
            console.error('[SellerProductsRestore]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to restore product' });
        }
    };

    listCustomers = async (req, res) => {
        try {
            return res.json(await this.sellerService.listCustomers(req.user.id));
        } catch (err) {
            console.error('[SellerCustomersList]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to load seller customers' });
        }
    };

    listReviews = async (req, res) => {
        try {
            return res.json(await this.sellerService.listReviews(req.user.id));
        } catch (err) {
            console.error('[SellerReviewsList]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to load seller reviews' });
        }
    };

    listMessageConversations = async (req, res) => {
        try {
            return res.json(await this.sellerService.listMessageConversations(req.user.id));
        } catch (err) {
            console.error('[SellerMessagesList]', this.formatError(err));
            return res.status(500).json({ conversations: [] });
        }
    };

    getConversationMessages = async (req, res) => {
        try {
            return res.json(await this.sellerService.getConversationMessages({
                conversationId: req.params.id,
                sellerId: req.user.id,
            }));
        } catch (err) {
            if (err instanceof SellerServiceError && err.status === 404) return res.status(404).json({ message: err.message });
            console.error('[SellerMessagesDetail]', this.formatError(err));
            return res.status(500).json({ messages: [] });
        }
    };

    sendConversationMessage = async (req, res) => {
        try {
            const payload = await this.sellerService.sendConversationMessage({
                conversationId: req.params.id,
                sellerId: req.user.id,
                content: req.body?.content,
            });
            this.io.to(`conv:${req.params.id}`).emit('message:received', {
                ...payload.message,
                senderRole: this.resolveSenderRole(req.user),
                conversationId: req.params.id,
            });
            return res.status(201).json(payload);
        } catch (err) {
            if (err instanceof SellerServiceError && err.status === 400) return res.status(400).json({ message: err.message });
            if (err instanceof SellerServiceError && err.status === 404) return res.status(404).json({ message: err.message });
            console.error('[SellerMessagesSend]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to send message' });
        }
    };

    getSellerOnboarding = async (req, res) => {
        try {
            return res.json(await this.sellerService.getSellerOnboarding(req.user.id));
        } catch (err) {
            console.error('[GetSellerOnboarding]', this.formatError(err));
            const mapped = this.mapDbError(err, 'Failed to load seller onboarding');
            return res.status(mapped.status).json({ message: mapped.message });
        }
    };

    updateSellerOnboarding = async (req, res) => {
        try {
            return res.json(await this.sellerService.updateSellerOnboarding(req.user.id, req.body));
        } catch (err) {
            if (err instanceof SellerServiceError && err.status === 400) return res.status(400).json({ message: err.message });
            if (err instanceof SellerServiceError && err.status === 404) return res.status(404).json({ message: err.message });
            console.error('[UpdateSellerOnboarding]', this.formatError(err));
            const mapped = this.mapDbError(err, 'Failed to update seller onboarding');
            return res.status(mapped.status).json({ message: mapped.message });
        }
    };

    getPublicProfile = async (req, res) => {
        try {
            return res.json(await this.sellerService.getPublicProfile(req.params.id));
        } catch (err) {
            if (err instanceof SellerServiceError && err.status === 404) return res.status(404).json({ message: err.message });
            console.error('[GetPublicSellerProfile]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to load seller profile.' });
        }
    };
}


module.exports = { SellerController };
