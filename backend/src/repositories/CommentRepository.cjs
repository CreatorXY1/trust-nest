'use strict';

class CommentRepository {
    constructor({ db }) {
        this.db = db;
    }

    /**
     * Inserts a new product comment.
     */
    async createComment({ id, productId, userId, content }) {
        const result = await this.db.query(
            `INSERT INTO product_comments (id, product_id, user_id, content)
             VALUES ($1, $2, $3, $4)
             RETURNING id, product_id, user_id, content, created_at, updated_at`,
            [id, productId, userId, content]
        );
        return result.rows[0];
    }

    /**
     * Lists active (non-deleted) comments for a product, newest first, with pagination.
     */
    async listComments(productId, { limit = 20, offset = 0 } = {}) {
        const safeLimit  = Math.min(Math.max(parseInt(limit,  10) || 20, 1), 50);
        const safeOffset = Math.max(parseInt(offset, 10) || 0, 0);

        const result = await this.db.query(
            `SELECT
               pc.id,
               pc.product_id,
               pc.user_id,
               pc.content,
               pc.created_at,
               pc.updated_at,
               u.name       AS user_name,
               u.avatar_url AS avatar_url
             FROM product_comments pc
             JOIN users u ON u.id = pc.user_id
            WHERE pc.product_id = $1
              AND pc.is_deleted  = FALSE
            ORDER BY pc.created_at DESC
            LIMIT  $2
            OFFSET $3`,
            [productId, safeLimit, safeOffset]
        );

        return result.rows;
    }

    /**
     * Finds a single non-deleted comment by id (used for ownership check before delete).
     */
    async findCommentById(commentId) {
        const result = await this.db.query(
            `SELECT id, product_id, user_id, is_deleted
               FROM product_comments
              WHERE id = $1`,
            [commentId]
        );
        return result.rows[0] ?? null;
    }

    /**
     * Soft-deletes a comment (sets is_deleted = TRUE, records timestamp).
     */
    async softDeleteComment(commentId) {
        const result = await this.db.query(
            `UPDATE product_comments
                SET is_deleted = TRUE,
                    deleted_at = NOW()
              WHERE id = $1
                AND is_deleted = FALSE
             RETURNING id`,
            [commentId]
        );
        return result.rows[0] ?? null;
    }
}

module.exports = { CommentRepository };
