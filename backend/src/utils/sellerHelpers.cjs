'use strict';

function roundMoney(value) {
    return Math.round(Number(value) * 100) / 100;
}

function calculateDiscountedSellerPrice(originalPrice, discount) {
    const base = Number(originalPrice);
    const percent = discount === null || discount === undefined ? 0 : Number(discount);
    if (!Number.isFinite(base) || base < 0) return Number.NaN;
    if (!Number.isFinite(percent) || percent < 0 || percent > 100) return Number.NaN;
    return roundMoney(base * (100 - percent) / 100);
}

function getProductArchiveExpiryDate(graceDays = 30) {
    const days = Math.max(Number.parseInt(graceDays, 10) || 30, 1);
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + days);
    return expiresAt;
}

function normalizeImageUrls(value) {
    let entries = value;
    if (typeof entries === 'string') {
        const trimmed = entries.trim();
        if (!trimmed) return [];
        try {
            const parsed = JSON.parse(trimmed);
            entries = Array.isArray(parsed) ? parsed : [trimmed];
        } catch {
            entries = [trimmed];
        }
    }
    if (!Array.isArray(entries)) return [];
    return Array.from(new Set(entries.map((entry) => String(entry ?? '').trim()).filter(Boolean)));
}

function normalizeSellerProduct(row, { normalizeCurrencyCode, normalizeProductTextList } = {}) {
    const normalizeCurrency = normalizeCurrencyCode ?? ((value) => String(value ?? '').trim().toUpperCase());
    const normalizeTextList = normalizeProductTextList ?? ((value, fallback = []) => (Array.isArray(value) ? value : fallback));
    const sellerCurrency = 'PHP';
    const archivedAt = row.archived_at ?? null;
    const archiveExpiresAt = row.archive_expires_at ?? null;
    const purgedAt = row.purged_at ?? null;
    const canRestore = Boolean(
        archivedAt &&
        !purgedAt &&
        archiveExpiresAt &&
        new Date(archiveExpiresAt).getTime() > Date.now()
    );

    return {
        id: row.id,
        name: row.name,
        description: row.description,
        category: row.category,
        condition: row.condition ?? 'NEW',
        conditionNote: row.condition_note ?? null,
        price: parseFloat(row.price ?? 0),
        originalPrice: row.original_price === null ? null : parseFloat(row.original_price),
        sellerCurrency,
        sellerPrice: row.seller_price === null || row.seller_price === undefined
            ? parseFloat(row.price ?? 0)
            : parseFloat(row.seller_price),
        sellerOriginalPrice:
            row.seller_original_price === null || row.seller_original_price === undefined
                ? (row.original_price === null ? null : parseFloat(row.original_price))
                : parseFloat(row.seller_original_price),
        discount: row.discount == null ? null : parseInt(row.discount, 10),
        stock: parseInt(row.stock ?? 0, 10),
        images: normalizeImageUrls(row.images),
        specs: normalizeTextList(row.specs, []),
        variants: normalizeTextList(row.variants, []),
        escrowFee: parseFloat(row.escrow_fee ?? 0),
        isActive: Boolean(row.is_active),
        avgRating: parseFloat(row.avg_rating ?? 0),
        reviewCount: parseInt(row.review_count ?? 0, 10),
        salesCount: parseInt(row.sales_count ?? 0, 10),
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        archivedAt,
        archiveExpiresAt,
        purgedAt,
        isArchived: Boolean(archivedAt),
        canRestore,
    };
}

module.exports = {
    calculateDiscountedSellerPrice,
    getProductArchiveExpiryDate,
    normalizeImageUrls,
    normalizeSellerProduct,
};
