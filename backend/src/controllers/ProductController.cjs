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
            const reviews = await this.productService.listProductReviews(req.params.id);
            return res.json({ reviews });
        } catch {
            return res.status(500).json({ reviews: [] });
        }
    };
}

module.exports = { ProductController };
