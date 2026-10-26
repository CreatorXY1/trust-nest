'use strict';

class ProductController {
    constructor({ productService }) {
        this.productService = productService;
    }

    listProducts = async (req, res) => {
        try {
            const payload = await this.productService.listProducts(req.query);
            return res.json(payload);
        } catch (err) {
            console.error('[Products]', err.message);
            return res.status(500).json({ message: 'Failed to fetch products' });
        }
    };

    getProduct = async (req, res) => {
        try {
            const product = await this.productService.getProductDetail(req.params.id);
            if (!product) return res.status(404).json({ message: 'Product not found' });
            return res.json({ product });
        } catch {
            return res.status(500).json({ message: 'Server error' });
        }
    };

    listReviews = async (req, res) => {
        try {
            const { sort = 'newest', limit = '20', offset = '0' } = req.query;
            const reviews = await this.productService.listProductReviews(req.params.id, {
                sort,
                limit: parseInt(limit, 10) || 20,
                offset: parseInt(offset, 10) || 0,
            });
            return res.json({ reviews });
        } catch {
            return res.status(500).json({ reviews: [] });
        }
    };

    getReviewStats = async (req, res) => {
        try {
            const stats = await this.productService.getReviewStats(req.params.id);
            return res.json({ stats });
        } catch {
            return res.status(500).json({ stats: { average: 0, totalCount: 0, distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } } });
        }
    };
}

module.exports = { ProductController };
