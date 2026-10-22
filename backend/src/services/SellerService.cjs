'use strict';

const { isCanonicalProductCategory, normalizeProductCategory } = require('../constants/productCategories.cjs');

const {
    calculateDiscountedSellerPrice,
    getProductArchiveExpiryDate,
    normalizeSellerProduct,
} = require('../utils/sellerHelpers.cjs');

const { evaluateSellerQualification } = require('../utils/verificationHelpers.cjs');
const { mapProductMediaUrls } = require('../utils/productMediaUrls.cjs');

class SellerServiceError extends Error {
    constructor(message, status = 500, payload = null) {
        super(message);
        this.status = status;
        this.payload = payload;
    }
}

class SellerService {
    constructor({
        sellerRepository,
        uuid,
        signToken,
        userPublicSelect,
        evaluateSellerQualification,
        normalizeCurrencyCode,
        normalizeProductTextList,
        normalizeImageUrls,
        toInteger,
        toMoney,
        toBoolean,
        toDiscountPercent,
        sanitizeText,
        getBaseExchangeRates,
        convertAmountToBase,
        uploadFile,
        maxProductImages,
        productArchiveGraceDays,
        normalizeAccountType,
        updateTrustScoreOnEvent,
    }) {
        this.sellerRepository = sellerRepository;
        this.uuid = uuid;
        this.signToken = signToken;
        this.userPublicSelect = userPublicSelect;
        this.evaluateSellerQualification = evaluateSellerQualification;
        this.normalizeCurrencyCode = normalizeCurrencyCode;
        this.normalizeProductTextList = normalizeProductTextList;
        this.normalizeImageUrls = normalizeImageUrls;
        this.toInteger = toInteger;
        this.toMoney = toMoney;
        this.toBoolean = toBoolean;
        this.toDiscountPercent = toDiscountPercent;
        this.sanitizeText = sanitizeText;
        this.getBaseExchangeRates = getBaseExchangeRates;
        this.convertAmountToBase = convertAmountToBase;
        this.uploadFile = uploadFile;
        this.maxProductImages = maxProductImages;
        this.productArchiveGraceDays = productArchiveGraceDays;
        this.normalizeAccountType = normalizeAccountType;
        this.updateTrustScoreOnEvent = updateTrustScoreOnEvent;
    }

    normalizeProduct(row) {
        const normalized=normalizeSellerProduct(row, {
            normalizeCurrencyCode: this.normalizeCurrencyCode,
            normalizeProductTextList: this.normalizeProductTextList,
        });
        return {
            ...normalized,
            images: mapProductMediaUrls(normalized.images),
            name:row.catalog_name??normalized.name,
            description:row.catalog_description??normalized.description,
            category:row.catalog_category??normalized.category,
            catalogProductId:row.catalog_product_id??null,
            sku:row.catalog_sku??null,
        };
    }

    async activateSeller(userId) {
        const existing = await this.sellerRepository.getUserById(userId, this.userPublicSelect);
        if (!existing) throw new SellerServiceError('User not found', 404);

        if (String(existing.role).toLowerCase() === 'admin') {
            return { token: this.signToken(existing), user: existing };
        }
        if (!['buyer', 'seller'].includes(String(existing.role ?? '').toLowerCase())) {
            throw new SellerServiceError('Store Hub and unsupported account roles cannot be activated through legacy Seller approval.', 409);
        }

        const merged = {
            ...existing,
            role: 'seller',
            seller_type: 'business',
        };
        const onboarding = this.evaluateSellerQualification(merged);
        const user = await this.sellerRepository.activateBusinessSeller({
            userId,
            onboarding,
            userPublicSelect: this.userPublicSelect,
        });
        if (!user) {
            throw new SellerServiceError('This account has a Store Hub relationship or its account role changed. Legacy Seller activation was blocked.', 409);
        }
        return { token: this.signToken(user), user, onboarding: this.evaluateSellerQualification(user) };
    }

    async getDashboard(scope, query) {
        const rangeCandidate = parseInt(query?.range ?? '14', 10);
        const rangeDays = [7, 14, 30, 365].includes(rangeCandidate) ? rangeCandidate : 14;
        const monthsBack = rangeDays >= 365 ? 11 : 5;
        const data = await this.sellerRepository.loadDashboard(scope, { rangeDays, monthsBack });
        const metrics = data.metrics;
        const numericRows = (rows) => rows.map((row) => ({
            label: row.label,
            value: parseFloat(row.value ?? 0),
            category: row.category ?? undefined,
        }));

        return {
            metrics: {
                totalProducts: parseInt(metrics.total_products ?? 0, 10),
                activeProducts: parseInt(metrics.active_products ?? 0, 10),
                lowStockProducts: parseInt(metrics.low_stock_products ?? 0, 10),
                activeOrders: parseInt(metrics.active_orders ?? 0, 10),
                completedOrders: parseInt(metrics.completed_orders ?? 0, 10),
                releasedRevenue: parseFloat(metrics.released_revenue ?? 0),
            },
            recentOrders: data.orders.map((row) => ({
                id: row.id,
                status: row.status,
                total: parseFloat(row.total ?? 0),
                created_at: row.created_at,
                buyer_name: row.buyer_name,
                item_count: parseInt(row.item_count ?? 0, 10),
                seller_subtotal: parseFloat(row.seller_subtotal ?? 0),
            })),
            charts: {
                productsByCategory: numericRows(data.productCategories),
                ordersByDay: numericRows(data.orderTrend),
                ordersByStatus: numericRows(data.orderStatuses),
                lowStockProducts: numericRows(data.lowStock),
                revenueByDay: numericRows(data.revenueTrend),
                completedOrdersByMonth: numericRows(data.completedMonthly),
            },
        };
    }

    async listProducts(scope) {
        const rows = await this.sellerRepository.listProducts(scope);
        return { products: rows.map((row) => this.normalizeProduct(row)) };
    }

    async listStoreHubCatalog(businessId) {
        return {products:await this.sellerRepository.listActiveStoreHubCatalog(businessId)};
    }

    async uploadProductPhotos({ files, userId, scope }) {
        const uploadedUrls = [];
        for (const file of files) {
            const key = `products/${scope}/${userId}/${Date.now()}-${this.uuid()}`;
            const url = await this.uploadFile(file.buffer, file.mimetype, key);
            uploadedUrls.push(url);
        }
        return { success: true, urls: uploadedUrls };
    }

    normalizeProductInput(body, user, existing = null) {
        if (body?.sellerCurrency !== undefined && String(body.sellerCurrency).trim().toUpperCase() !== 'PHP') {
            throw new SellerServiceError('TrustNest seller listings are fixed to PHP.', 400);
        }
        const name = existing && body?.name === undefined ? existing.name : String(body?.name ?? '').trim();
        const description = existing && body?.description === undefined
            ? existing.description
            : (body?.description === undefined ? null : String(body.description).trim() || null);
        const category = existing && body?.category === undefined
            ? normalizeProductCategory(existing.category)
            : (String(body?.category ?? 'Furniture').trim() || 'Furniture');
        const sellerCurrency = 'PHP';
        const stock = existing && body?.stock === undefined ? this.toInteger(existing.stock, 0) : this.toInteger(body?.stock, Number.NaN);
        const escrowFee = existing && body?.escrowFee === undefined ? this.toMoney(existing.escrow_fee, 2.5) : this.toMoney(body?.escrowFee, existing ? Number.NaN : 2.5);
        const images = existing && body?.images === undefined
            ? this.normalizeImageUrls(existing.images)
            : this.normalizeImageUrls(body?.images);
        const specs = existing && body?.specs === undefined && body?.specsText === undefined
            ? this.normalizeProductTextList(existing.specs, [])
            : this.normalizeProductTextList(body?.specsText ?? body?.specs, []);
        const variants = existing && body?.variants === undefined && body?.variantsText === undefined
            ? this.normalizeProductTextList(existing.variants, [])
            : this.normalizeProductTextList(body?.variantsText ?? body?.variants, []);
        const isActive = existing && body?.isActive === undefined ? Boolean(existing.is_active) : this.toBoolean(body?.isActive, true);
        const conditionNote = existing && body?.conditionNote === undefined
            ? this.sanitizeText(existing.condition_note, 120)
            : this.sanitizeText(body?.conditionNote, 120);

        let sellerOriginalPrice = existing ? (existing.seller_original_price ?? existing.original_price) : null;
        if (!existing && body?.originalPrice !== undefined && body?.originalPrice !== null && body?.originalPrice !== '') {
            sellerOriginalPrice = this.toMoney(body?.originalPrice, Number.NaN);
        }
        if (existing && body?.originalPrice !== undefined) {
            sellerOriginalPrice = body.originalPrice === null || body.originalPrice === ''
                ? null
                : this.toMoney(body.originalPrice, Number.NaN);
        }

        const normalizedSellerOriginalPrice = sellerOriginalPrice === null ? null : this.toMoney(sellerOriginalPrice, Number.NaN);
        const discount = existing && body?.discount === undefined ? existing.discount : this.toDiscountPercent(body?.discount);
        const sellerPrice = calculateDiscountedSellerPrice(normalizedSellerOriginalPrice, discount);

        return {
            name,
            description,
            category,
            sellerCurrency,
            stock,
            escrowFee,
            images,
            specs,
            variants,
            isActive,
            conditionNote,
            sellerOriginalPrice: normalizedSellerOriginalPrice,
            discount,
            sellerPrice,
        };
    }

    validateProductInput(input) {
        if (!input.name) throw new SellerServiceError('Product name is required', 400);
        if (!isCanonicalProductCategory(input.category)) throw new SellerServiceError('Choose one of the supported TrustNest product categories.', 400);
        if (!Number.isInteger(input.stock) || input.stock < 0) throw new SellerServiceError('Stock must be a non-negative integer', 400);
        if (!Number.isFinite(input.escrowFee) || input.escrowFee < 0) throw new SellerServiceError('Escrow fee must be a valid non-negative number', 400);
        if (input.images.length > this.maxProductImages) {
            throw new SellerServiceError(`You can upload up to ${this.maxProductImages} photos per listing.`, 400);
        }
        if (!Number.isFinite(input.sellerOriginalPrice) || input.sellerOriginalPrice < 0) {
            throw new SellerServiceError('Original price is required and must be a valid non-negative number', 400);
        }
        if (input.discount !== null && (!Number.isInteger(input.discount) || input.discount < 0 || input.discount > 100)) {
            throw new SellerServiceError('Discount must be between 0 and 100', 400);
        }
        if (!Number.isFinite(input.sellerPrice) || input.sellerPrice < 0 || input.sellerPrice > input.sellerOriginalPrice) {
            throw new SellerServiceError('Calculated price is invalid for the original price and discount', 400);
        }
    }

    async convertProductPrices(input) {
        const ratesResult = await this.getBaseExchangeRates();
        const rates = ratesResult?.rates ?? { PHP: 1 };
        const price = this.toMoney(this.convertAmountToBase(input.sellerPrice, input.sellerCurrency, rates), Number.NaN);
        const originalPrice = input.sellerOriginalPrice === null
            ? null
            : this.toMoney(this.convertAmountToBase(input.sellerOriginalPrice, input.sellerCurrency, rates), Number.NaN);

        if (!Number.isFinite(price) || price < 0) {
            throw new SellerServiceError(`Unsupported listing currency: ${input.sellerCurrency}`, 400);
        }
        if (originalPrice !== null && (!Number.isFinite(originalPrice) || originalPrice < 0)) {
            throw new SellerServiceError(`Unsupported listing currency: ${input.sellerCurrency}`, 400);
        }
        return { price, originalPrice };
    }

    async createProduct({ sellerId, businessId = null, actorId, requestId, user, body }) {
        let normalizedBody=body;
        if(businessId){
            const catalog=await this.sellerRepository.findAuthorizedCatalogProduct({businessId,sellerId,catalogProductId:body?.catalogProductId});
            if(!catalog)throw new SellerServiceError('Choose an active catalog product authorized for this Business.',409);
            normalizedBody={
                ...body,
                name:catalog.name,description:catalog.description,category:normalizeProductCategory(catalog.category),
                stock:catalog.stock_quantity,images:catalog.images,specs:catalog.specifications,
                variants:catalog.variants,escrowFee:catalog.escrow_fee_percent,
                price:catalog.final_price,originalPrice:catalog.original_price,
                discount:catalog.discount_percent,
            };
        }
        const input = this.normalizeProductInput(normalizedBody, user);
        this.validateProductInput(input);
        const prices = await this.convertProductPrices(input);
        const row = await this.sellerRepository.createProduct({
            id: this.uuid(),
            sellerId,
            businessId,
            catalogProductId:body?.catalogProductId,
            actorId,
            requestId,
            ...input,
            ...prices,
        });
        return { product: this.normalizeProduct(row) };
    }

    async updateProduct({ productId, sellerId, actorId, requestId, user, body }) {
        const scope = typeof sellerId === 'object' && sellerId !== null ? sellerId : { sellerId };
        const existing = await this.sellerRepository.findEditableProduct(productId, scope);
        if (!existing) throw new SellerServiceError('Product not found', 404);
        let normalizedBody=scope.businessId
            ? {...body,name:existing.catalog_name??existing.name,description:existing.catalog_description??existing.description,
                category:normalizeProductCategory(existing.catalog_category??existing.category),isActive:body?.isActive}
            : body;
        if (scope.businessId) {
            const catalog=await this.sellerRepository.findAuthorizedCatalogProduct({
                businessId:scope.businessId,sellerId:scope.sellerId,catalogProductId:existing.catalog_product_id,
            });
            if (!catalog) throw new SellerServiceError('The catalog product is no longer active or authorized.',409);
            normalizedBody={
                ...normalizedBody,
                stock:catalog.stock_quantity,images:catalog.images,specs:catalog.specifications,
                variants:catalog.variants,escrowFee:catalog.escrow_fee_percent,
                price:catalog.final_price,originalPrice:catalog.original_price,
                discount:catalog.discount_percent,
            };
        }
        const input = this.normalizeProductInput(normalizedBody, user, existing);
        this.validateProductInput(input);
        const prices = await this.convertProductPrices(input);
        const row = await this.sellerRepository.updateProduct({
            productId,
            sellerId: scope.sellerId,
            businessId: scope.businessId ?? null,
            actorId,
            requestId,
            ...input,
            ...prices,
        });
        return { product: this.normalizeProduct(scope.businessId ? {
            ...row,catalog_name:existing.catalog_name,catalog_description:existing.catalog_description,
            catalog_category:existing.catalog_category,catalog_sku:existing.catalog_sku,
        } : row) };
    }

    async updateProductActive({ productId, sellerId, isActive, actorId, requestId }) {
        const scope=typeof sellerId==='object'&&sellerId!==null?sellerId:{sellerId};
        const existing=await this.sellerRepository.findEditableProduct(productId,scope);
        if(!existing)throw new SellerServiceError('Product not found',404);
        const row = await this.sellerRepository.updateProductActive(productId, sellerId, this.toBoolean(isActive, true), actorId, requestId);
        if (!row) throw new SellerServiceError('Product not found', 404);
        return { product: this.normalizeProduct(scope.businessId?{
            ...row,catalog_sku:existing.catalog_sku,catalog_name:existing.catalog_name,
            catalog_description:existing.catalog_description,catalog_category:existing.catalog_category,
        }:row) };
    }

    async archiveProduct({ productId, sellerId, actorId, requestId }) {
        const archiveExpiresAt = getProductArchiveExpiryDate(this.productArchiveGraceDays);
        const row = await this.sellerRepository.archiveProduct(productId, sellerId, archiveExpiresAt, actorId, requestId);
        if (!row) throw new SellerServiceError('Product not found or already archived', 404);
        return {
            product: this.normalizeProduct(row),
            message: `Product archived. It will be permanently deleted after ${this.productArchiveGraceDays} days.`,
        };
    }

    async restoreProduct({ productId, sellerId, actorId, requestId }) {
        const row = await this.sellerRepository.restoreProduct(productId, sellerId, actorId, requestId);
        if (!row) throw new SellerServiceError('Archived product not found or restore window expired', 404);
        return {
            product: this.normalizeProduct(row),
            message: 'Product restored successfully.',
        };
    }

    async listCustomers(scope) {
        const rows = await this.sellerRepository.listCustomers(scope);
        return {
            customers: rows.map((row) => ({
                id: row.id,
                name: row.name,
                email: row.email,
                phone: row.phone,
                avatarUrl: row.avatar_url,
                ordersCount: parseInt(row.orders_count ?? 0, 10),
                totalSpent: parseFloat(row.total_spent ?? 0),
                lastOrderDate: row.last_order_date,
            })),
        };
    }

    async listReviews(scope) {
        const rows = await this.sellerRepository.listReviews(scope);
        return {
            reviews: rows.map((row) => ({
                id: row.id,
                rating: parseInt(row.rating ?? 0, 10),
                body: row.body,
                createdAt: row.created_at,
                productName: row.product_name,
                productId: row.product_id,
                buyerName: row.buyer_name,
                buyerAvatar: row.buyer_avatar,
            })),
        };
    }

    async getSellerOnboarding(userId) {
        const user = await this.sellerRepository.getUserById(userId, this.userPublicSelect);
        if (!user) throw new SellerServiceError('User not found', 404);
        const onboarding = this.evaluateSellerQualification(user);
        return { user, onboarding };
    }

    async updateSellerOnboarding(userId, body) {
        const {
            accountType,
            businessType,
            storeName,
            businessAddress,
            businessCity,
            businessCountry,
            governmentIdNumber,
            businessRegistrationNumber,
            taxIdentificationNumber,
            payoutMethod,
            payoutAccount,
            preferredCurrency,
        } = body;

        return await this.sellerRepository.withTransaction(async (client) => {
            const existing = await this.sellerRepository.getUserById(userId, this.userPublicSelect);
            if (!existing) throw new SellerServiceError('User not found', 404);

            const desiredAccountType = this.normalizeAccountType(
                accountType
                ?? (existing.role === 'seller' ? 'business_seller' : 'buyer')
            );

            let nextRole = existing.role;
            let nextSellerType = existing.seller_type;

            if (desiredAccountType === 'buyer') {
                throw new SellerServiceError('Seller onboarding requires seller account type', 400);
            }

            if (existing.role === 'buyer') {
                nextRole = 'seller';
                nextSellerType = 'business';
            } else if (existing.role === 'seller') {
                nextSellerType = 'business';
            } else if (existing.role !== 'admin') {
                throw new SellerServiceError('Unsupported account role for onboarding', 400);
            }

            const payload = {
                role: nextRole,
                seller_type: nextSellerType,
                business_type: businessType !== undefined ? this.sanitizeText(businessType, 80) : existing.business_type,
                store_name: storeName !== undefined ? this.sanitizeText(storeName, 120) : existing.store_name,
                business_address: businessAddress !== undefined ? this.sanitizeText(businessAddress, 240) : existing.business_address,
                business_city: businessCity !== undefined ? this.sanitizeText(businessCity, 120) : existing.business_city,
                business_country: businessCountry !== undefined ? this.sanitizeText(businessCountry, 120) : existing.business_country,
                government_id_number: governmentIdNumber !== undefined ? this.sanitizeText(governmentIdNumber, 120) : existing.government_id_number,
                business_registration_number: businessRegistrationNumber !== undefined ? this.sanitizeText(businessRegistrationNumber, 120) : existing.business_registration_number,
                tax_identification_number: taxIdentificationNumber !== undefined ? this.sanitizeText(taxIdentificationNumber, 120) : existing.tax_identification_number,
                payout_method: payoutMethod !== undefined ? this.sanitizeText(payoutMethod, 80) : existing.payout_method,
                payout_account: payoutAccount !== undefined ? this.sanitizeText(payoutAccount, 160) : existing.payout_account,
                preferred_currency: preferredCurrency !== undefined
                    ? (this.sanitizeText(preferredCurrency, 12)?.toUpperCase() ?? null)
                    : existing.preferred_currency,
            };

            const onboarding = this.evaluateSellerQualification(payload);
            const canSellAfterOnboarding = Boolean(existing.seller_can_sell && existing.verification_status === 'VERIFIED');

            const user = await this.sellerRepository.updateSellerOnboarding(client, {
                userId,
                role: payload.role,
                sellerType: payload.seller_type,
                onboardingStep: onboarding.step,
                onboardingCompleted: onboarding.completed,
                canSell: canSellAfterOnboarding,
                businessType: payload.business_type,
                storeName: payload.store_name,
                businessAddress: payload.business_address,
                businessCity: payload.business_city,
                businessCountry: payload.business_country,
                governmentIdNumber: payload.government_id_number,
                businessRegistrationNumber: payload.business_registration_number,
                taxIdentificationNumber: payload.tax_identification_number,
                payoutMethod: payload.payout_method,
                payoutAccount: payload.payout_account,
                preferredCurrency: payload.preferred_currency,
                userPublicSelect: this.userPublicSelect,
            });

            if (!user) {
                throw new SellerServiceError('This account has a Store Hub relationship or its account role changed. Legacy Seller onboarding cannot update it.', 409);
            }

            if (onboarding.completed && user.verification_status !== 'VERIFIED' && user.verification_status !== 'SUSPENDED') {
                const existingVerification = await this.sellerRepository.findExistingVerification(client, userId);
                if (!existingVerification) {
                    const verificationId = this.uuid();
                    await this.sellerRepository.createSellerVerification(client, {
                        id: verificationId,
                        sellerId: userId,
                        governmentIdType: payload.government_id_number ? 'ONBOARDING_ID_NUMBER' : null,
                        storeName: payload.store_name,
                        contactPhone: user.phone || null,
                        contactEmail: user.email,
                        bankName: payload.payout_method === 'Bank' ? payload.payout_method : null,
                        bankAccountNumber: payload.payout_method === 'Bank' ? payload.payout_account : null,
                        gcashNumber: payload.payout_method === 'GCash' ? payload.payout_account : null,
                    });
                    await this.sellerRepository.createVerificationLog(client, {
                        id: this.uuid(),
                        verificationId,
                        action: 'SUBMITTED',
                        note: 'Seller completed onboarding and entered verification review',
                        newStatus: 'PENDING',
                    });
                    if (this.updateTrustScoreOnEvent) {
                        await this.updateTrustScoreOnEvent(userId, 'ONBOARDING_VERIFICATION_CREATED');
                    }
                }
            }

            return {
                token: this.signToken(user),
                user,
                onboarding: this.evaluateSellerQualification(user),
            };
        });
    }

    async getPublicProfile(sellerId) {
        const seller = await this.sellerRepository.getPublicSellerProfile(sellerId);
        if (!seller) throw new SellerServiceError('Seller not found.', 404);

        const [badges, products] = await Promise.all([
            this.sellerRepository.getSellerActiveBadges(sellerId),
            this.sellerRepository.getSellerRecentProducts(sellerId, 6),
        ]);

        return {
            profile: {
                id: seller.id,
                name: seller.name,
                avatarUrl: seller.avatar_url,
                joinedDate: seller.created_at,
                isVerified: seller.is_verified,
                verificationStatus: seller.verification_status,
                trustScore: seller.trust_score ?? 50,
                trustCategory: seller.trust_category ?? 'MODERATE',
                responseTimeAvg: seller.response_time_avg,
                avgRating: parseFloat(seller.avg_rating ?? 0),
                totalOrders: parseInt(seller.total_orders ?? 0),
                badges: badges.map((b) => b.badge_type),
            },
            products,
        };
    }

}


module.exports = { SellerService, SellerServiceError };
