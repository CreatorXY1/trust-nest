'use strict';

const { SellerServiceError } = require('../services/SellerService.cjs');

function sellerResourceOwnerId(req) {
    return req.sellerResourceOwnerId ?? req.user.id;
}

function sellerResourceScope(req) {
    return req.storeHubContext
        ? { sellerId: req.user.id, businessId: req.storeHubContext.businessId }
        : { sellerId: sellerResourceOwnerId(req), businessId: null };
}

class SellerController {
    constructor({
        sellerService,
        formatError,
        mapDbError,
        productImageUpload,
        maxProductImages,
        mapProductPhotoUploadError,
    }) {
        this.sellerService = sellerService;
        this.formatError = formatError;
        this.mapDbError = mapDbError;
        this.productImageUpload = productImageUpload;
        this.maxProductImages = maxProductImages;
        this.mapProductPhotoUploadError = mapProductPhotoUploadError;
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
            return res.json(await this.sellerService.getDashboard(sellerResourceScope(req), req.query));
        } catch (err) {
            console.error('[SellerDashboard]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to load seller dashboard' });
        }
    };

    listProducts = async (req, res) => {
        try {
            return res.json(await this.sellerService.listProducts(sellerResourceScope(req)));
        } catch (err) {
            console.error('[SellerProductsList]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to load seller products' });
        }
    };

    listStoreHubCatalog = async (req,res) => {
        try{return res.json(await this.sellerService.listStoreHubCatalog(req.storeHubContext.businessId));}
        catch(err){
            console.error('[SellerStoreHubCatalog]',this.formatError(err));
            return res.status(500).json({message:'Failed to load authorized Business catalog products.'});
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
                    userId: req.storeHubContext ? req.storeHubContext.businessId : sellerResourceOwnerId(req),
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
                sellerId: req.storeHubContext ? req.user.id : sellerResourceOwnerId(req),
                businessId: req.storeHubContext?.businessId ?? null,
                actorId: req.user.id,
                requestId: req.id ?? req.requestId,
                user: req.user,
                body: req.body,
            }));
        } catch (err) {
            if (err instanceof SellerServiceError && err.status) return res.status(err.status).json({ message: err.message });
            console.error('[SellerProductsCreate]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to create product' });
        }
    };

    updateProduct = async (req, res) => {
        try {
            return res.json(await this.sellerService.updateProduct({
                productId: req.params.id,
                sellerId: sellerResourceScope(req),
                actorId: req.user.id,
                requestId: req.id ?? req.requestId,
                user: req.user,
                body: req.body,
            }));
        } catch (err) {
            if (err instanceof SellerServiceError && err.status) return res.status(err.status).json({ message: err.message });
            console.error('[SellerProductsUpdate]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to update product' });
        }
    };

    updateProductActive = async (req, res) => {
        try {
            return res.json(await this.sellerService.updateProductActive({
                productId: req.params.id,
                sellerId: sellerResourceScope(req),
                isActive: req.body?.isActive,
                actorId: req.user.id,
                requestId: req.id ?? req.requestId,
            }));
        } catch (err) {
            if (err instanceof SellerServiceError && err.status) return res.status(err.status).json({ message: err.message });
            console.error('[SellerProductsActive]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to update product visibility' });
        }
    };

    archiveProduct = async (req, res) => {
        try {
            return res.json(await this.sellerService.archiveProduct({
                productId: req.params.id,
                sellerId: sellerResourceScope(req),
                actorId: req.user.id,
                requestId: req.id ?? req.requestId,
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
                sellerId: sellerResourceScope(req),
                actorId: req.user.id,
                requestId: req.id ?? req.requestId,
            }));
        } catch (err) {
            if (err instanceof SellerServiceError && err.status === 404) return res.status(404).json({ message: err.message });
            console.error('[SellerProductsRestore]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to restore product' });
        }
    };

    listCustomers = async (req, res) => {
        try {
            return res.json(await this.sellerService.listCustomers(sellerResourceScope(req)));
        } catch (err) {
            console.error('[SellerCustomersList]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to load seller customers' });
        }
    };

    listReviews = async (req, res) => {
        try {
            return res.json(await this.sellerService.listReviews(sellerResourceScope(req)));
        } catch (err) {
            console.error('[SellerReviewsList]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to load seller reviews' });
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

    listPublicStoreDirectory = async (_req, res) => {
        try {
            return res.json(await this.sellerService.listPublicStoreDirectory());
        } catch (err) {
            console.error('[ListPublicStoreDirectory]', this.formatError(err));
            return res.status(500).json({ message: 'Failed to load the store directory.' });
        }
    };
}


module.exports = { SellerController };
