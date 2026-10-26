'use strict';

class CommentServiceError extends Error {
    constructor(message, status = 500) {
        super(message);
        this.status = status;
    }
}

class CommentService {
    constructor({ commentRepository, uuid, sanitizeText }) {
        this.commentRepository = commentRepository;
        this.uuid = uuid;
        this.sanitizeText = sanitizeText;
    }

    /**
     * Creates a new comment on a product.
     * Any authenticated user (buyer or seller) may comment.
     */
    async createComment({ productId, userId, content }) {
        const sanitized = this.sanitizeText ? this.sanitizeText(content, 1000) : (content ?? '').trim().substring(0, 1000);
        if (!sanitized || sanitized.length < 1) {
            throw new CommentServiceError('Comment content is required.', 400);
        }

        const row = await this.commentRepository.createComment({
            id: this.uuid(),
            productId,
            userId,
            content: sanitized,
        });

        return {
            id:        row.id,
            productId: row.product_id,
            userId:    row.user_id,
            content:   row.content,
            createdAt: row.created_at,
            updatedAt: row.updated_at,
        };
    }

    /**
     * Returns a paginated list of active comments for a product.
     */
    async listComments(productId, { limit = 20, offset = 0 } = {}) {
        const rows = await this.commentRepository.listComments(productId, { limit, offset });
        return rows.map((r) => ({
            id:        r.id,
            productId: r.product_id,
            userId:    r.user_id,
            content:   r.content,
            createdAt: r.created_at,
            updatedAt: r.updated_at,
            userName:  r.user_name,
            avatarUrl: r.avatar_url,
        }));
    }

    /**
     * Soft-deletes a comment. Only the comment author may delete their own comment.
     */
    async deleteComment({ commentId, userId }) {
        const comment = await this.commentRepository.findCommentById(commentId);
        if (!comment || comment.is_deleted) {
            throw new CommentServiceError('Comment not found.', 404);
        }
        if (String(comment.user_id) !== String(userId)) {
            throw new CommentServiceError('You are not authorized to delete this comment.', 403);
        }

        const deleted = await this.commentRepository.softDeleteComment(commentId);
        if (!deleted) {
            throw new CommentServiceError('Comment could not be deleted.', 409);
        }
        return { success: true };
    }
}

module.exports = { CommentService, CommentServiceError };
