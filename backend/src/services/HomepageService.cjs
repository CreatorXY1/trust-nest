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
        description: 'Move-in basics for a comfortable first space.',
        queries: ['sofa', 'mattress', 'dining table'],
    },
    {
        slug: 'kitchen-refresh-kit',
        title: 'Kitchen refresh kit',
        description: 'Everyday tools for cooking, prep, and serving.',
        image: '/images/home-kits/kitchen-refresh-kit.jpg',
        imageAlt: 'Mint green kitchen tools arranged on a work surface',
        queries: ['cast iron', 'air fryer', 'blender'],
    },
    {
        slug: 'basic-home-toolbox',
        title: 'Basic home toolbox',
        description: 'Practical tools for repairs and weekend projects.',
        image: '/images/home-kits/basic-home-toolbox.jpg',
        imageAlt: 'Hand tools arranged for a home workshop project',
        queries: ['cordless drill', 'laser distance', 'tool backpack'],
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
            // Image-backed kits remain visible while their matching production
            // listings are being prepared; unrelated products must not fill
            // the card just to make the collection look complete.
            starterKits: starterKits.filter((kit) => kit.items.length > 0 || kit.image),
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
        const results = await Promise.all(definition.queries.map((q) => this.productService.listProducts({
            q,
            sort: 'popular',
            limit: 1,
        })));
        const items = results.flatMap((result) => result.products.slice(0, 1));
        const total = items.reduce((sum, product) => sum + Number(product.price || 0), 0);
        return {
            slug: definition.slug,
            title: definition.title,
            description: definition.description,
            image: definition.image ?? null,
            imageAlt: definition.imageAlt ?? definition.title,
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
