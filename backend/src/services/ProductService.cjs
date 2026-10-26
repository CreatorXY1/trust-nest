'use strict';

const { normalizeImageUrls } = require('../utils/sellerHelpers.cjs');
const { mapProductMediaUrls, toProductMediaUrl } = require('../utils/productMediaUrls.cjs');
const { normalizeProductCategory } = require('../constants/productCategories.cjs');

class ProductService {
    constructor({ productRepository, normalizeCurrencyCode, normalizeProductTextList }) {
        this.productRepository = productRepository;
        this.normalizeCurrencyCode = normalizeCurrencyCode;
        this.normalizeProductTextList = normalizeProductTextList;
    }

    async listProducts(query) {
        const { q, category, sort, minPrice, maxPrice, page = 1, limit = 12 } = query;
        const parsedPage = parseInt(page);
        const parsedLimit = parseInt(limit);
        const offset = (parsedPage - 1) * parsedLimit;

        const result = await this.productRepository.listProducts({
            q,
            category,
            sort,
            minPrice,
            maxPrice,
            limit: parsedLimit,
            offset,
        });

        return {
            products: result.rows.map((row) => this.normalize(row)),
            total: result.total,
            page: parsedPage,
        };
    }

    async getProductDetail(productId) {
        const row = await this.productRepository.findActiveProductById(productId);
        if (!row) return null;
        return this.normalizeDetail(row);
    }

    async listProductReviews(productId, { sort = 'newest', limit = 20, offset = 0 } = {}) {
        const rows = await this.productRepository.listProductReviews(productId, { sort, limit, offset });
        return rows.map((r) => ({
            id: r.id,
            rating: r.rating,
            body: r.body,
            date: r.created_at,
            userName: r.user_name,
            avatarUrl: r.avatar_url,
        }));
    }

    async getReviewStats(productId) {
        return this.productRepository.getReviewStats(productId);
    }

    normalize(row) {
        const sellerCurrency = 'PHP';
        const images = mapProductMediaUrls(normalizeImageUrls(row.images));
        return {
            id: row.id, name: row.name, price: parseFloat(row.effective_price ?? row.price),
            originalPrice: row.effective_seller_original_price != null
                ? parseFloat(row.effective_seller_original_price)
                : (row.original_price == null ? null : parseFloat(row.original_price)),
            sellerCurrency,
            sellerPrice: row.effective_seller_price !== null && row.effective_seller_price !== undefined
                ? parseFloat(row.effective_seller_price)
                : (row.seller_price === null || row.seller_price === undefined
                    ? parseFloat(row.price ?? 0)
                    : parseFloat(row.seller_price)),
            sellerOriginalPrice:
                row.effective_seller_original_price !== null && row.effective_seller_original_price !== undefined
                    ? parseFloat(row.effective_seller_original_price)
                    : (row.seller_original_price === null || row.seller_original_price === undefined
                        ? (row.original_price == null ? null : parseFloat(row.original_price))
                        : parseFloat(row.seller_original_price)),
            discount: row.effective_discount !== null && row.effective_discount !== undefined
                ? parseInt(row.effective_discount, 10)
                : (row.discount == null ? null : parseInt(row.discount, 10)),
            image: images[0] ?? null,
            images,
            rating: parseFloat(row.avg_rating ?? 0),
            reviewCount: parseInt(row.review_count ?? 0),
            stock: parseInt(row.stock ?? 0),
            category: normalizeProductCategory(row.catalog_category ?? row.category),
            condition: row.condition ?? 'NEW',
            conditionNote: row.condition_note ?? null,
            sellerId: row.seller_id,
            businessName: row.business_name,
            sellerName: row.business_name,
            businessCity: row.business_city ?? null,
            businessProfileImageUrl: toProductMediaUrl(row.business_profile_image_url),
            sellerVerified: row.seller_verified ?? false,
            escrowFee: parseFloat(row.escrow_fee ?? 2.50),
        };
    }

    normalizeDetail(row) {
        return {
            ...this.normalize(row),
            description: row.catalog_description ?? row.description,
            specs: this.normalizeProductTextList(row.specs, []),
            variants: this.normalizeProductTextList(row.variants, []),
            sellerRating: parseFloat(row.seller_rating ?? 0),
            sellerOrders: parseInt(row.seller_orders ?? 0),
        };
    }
}

module.exports = { ProductService };
