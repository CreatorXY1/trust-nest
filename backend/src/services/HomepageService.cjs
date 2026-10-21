'use strict';

const BUDGET_LINKS = [
    { label: 'Under ₱1K', filters: { maxPrice: 1000 } },
    { label: 'Under ₱3,000', filters: { maxPrice: 3000 } },
    { label: 'Under ₱5,000', filters: { maxPrice: 5000 } },
    { label: 'Under ₱10,000', filters: { maxPrice: 10000 } },
    { label: 'Big-ticket appliances', filters: { category: 'Large Appliances' } },
];

const STARTER_KIT_DEFINITIONS = [
    {
        slug: 'new-apartment-kit',
        title: 'New apartment kit',
        categories: ['Bedding & Sleep', 'Large Appliances', 'Home Decor'],
    },
    {
        slug: 'kitchen-refresh-kit',
        title: 'Kitchen refresh kit',
        categories: ['Kitchen & Dining', 'Home Decor', 'Large Appliances'],
    },
    {
        slug: 'basic-home-toolbox',
        title: 'Basic home toolbox',
        categories: ['Electrical Tools'],
    },
];

const FAQ_ENTRIES = [
    {
        id: 'seller-payment',
        question: 'When does the seller get paid?',
        answer: 'For online payments, TrustNest holds the funds in escrow while the order is delivered. Your delivery confirmation and the applicable finance review determine when the funds can be released.',
    },
    {
        id: 'payment-methods',
        question: 'Which payment methods can I use?',
        answer: 'Checkout currently supports card payment, GCash, Maya, and cash on delivery when the listing and delivery flow allow it.',
    },
    {
        id: 'damaged-item',
        question: 'What if my item arrives damaged?',
        answer: 'Keep the item and order evidence, then open a dispute from the order flow so the support team can review the delivery and listing evidence before the transaction is resolved.',
    },
    {
        id: 'delivery-tracking',
        question: 'How do I track my delivery?',
        answer: 'Open the order from your account to view the current delivery status and tracking details provided for that order.',
    },
];

class HomepageService {
    constructor({ productService, homepageRepository }) {
        this.productService = productService;
        this.homepageRepository = homepageRepository;
    }

    async getContent() {
        const [starterKits, testimonialRows] = await Promise.all([
            Promise.all(STARTER_KIT_DEFINITIONS.map((definition) => this.buildStarterKit(definition))),
            this.homepageRepository.listPublishedTestimonials(),
        ]);

        return {
            budgetLinks: BUDGET_LINKS,
            starterKits: starterKits.filter((kit) => kit.items.length > 0),
            testimonials: testimonialRows.map((row) => ({
                id: row.id,
                rating: Number(row.rating),
                quote: row.body,
                buyerName: this.anonymizeBuyerName(row.buyer_name),
                productId: row.product_id,
                productName: row.product_name,
                date: row.created_at,
            })),
            faqs: FAQ_ENTRIES,
        };
    }

    async buildStarterKit(definition) {
        const results = await Promise.all(definition.categories.map((category) => this.productService.listProducts({
            category,
            sort: 'popular',
            limit: 1,
        })));
        const items = results.flatMap((result) => result.products.slice(0, 1));
        const total = items.reduce((sum, product) => sum + Number(product.price || 0), 0);
        return {
            slug: definition.slug,
            title: definition.title,
            description: items.map((product) => product.category).filter(Boolean).join(' · '),
            items,
            total: items.length ? Number(total.toFixed(2)) : null,
        };
    }

    anonymizeBuyerName(value) {
        const name = String(value ?? '').trim();
        if (!name) return 'TrustNest buyer';
        const first = name.split(/\s+/)[0];
        return `${first} · Verified purchase`;
    }
}

module.exports = { HomepageService, BUDGET_LINKS, FAQ_ENTRIES, STARTER_KIT_DEFINITIONS };
