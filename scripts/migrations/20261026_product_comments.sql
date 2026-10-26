-- ============================================================
--  Migration: product_comments table
--  Date: 2026-10-26
--  Purpose: Adds a dedicated product_comments table to support
--           customer discussion and pre-purchase questions on
--           product detail pages. Comments are strictly separate
--           from product reviews and do not affect avg_rating,
--           review_count, or seller trust scores.
-- ============================================================

CREATE TABLE IF NOT EXISTS product_comments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    content TEXT NOT NULL CHECK (char_length(trim(content)) >= 1 AND char_length(content) <= 1000),
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Partial index: optimized for active comment feed per product (newest first)
CREATE INDEX IF NOT EXISTS idx_product_comments_active_feed
    ON product_comments (product_id, created_at DESC)
    WHERE is_deleted = FALSE;

-- Index: author lookups for deletion ownership verification
CREATE INDEX IF NOT EXISTS idx_product_comments_user_id
    ON product_comments (user_id);
