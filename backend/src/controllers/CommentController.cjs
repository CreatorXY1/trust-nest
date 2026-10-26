'use strict';

const { CommentServiceError } = require('../services/CommentService.cjs');

class CommentController {
    constructor({ commentService }) {
        this.commentService = commentService;
    }

    createComment = async (req, res) => {
        try {
            const { id: productId } = req.params;
            const { id: userId } = req.user;
            const { content } = req.body;

            const comment = await this.commentService.createComment({ productId, userId, content });
            return res.status(201).json({ comment });
        } catch (err) {
            if (err instanceof CommentServiceError) {
                return res.status(err.status).json({ message: err.message });
            }
            console.error('[Comments] createComment error:', err.message);
            return res.status(500).json({ message: 'Failed to post comment.' });
        }
    };

    listComments = async (req, res) => {
        try {
            const { id: productId } = req.params;
            const { limit = '20', offset = '0' } = req.query;

            const comments = await this.commentService.listComments(productId, {
                limit:  parseInt(limit,  10) || 20,
                offset: parseInt(offset, 10) || 0,
            });
            return res.json({ comments });
        } catch (err) {
            console.error('[Comments] listComments error:', err.message);
            return res.status(500).json({ comments: [] });
        }
    };

    deleteComment = async (req, res) => {
        try {
            const { commentId } = req.params;
            const { id: userId } = req.user;

            await this.commentService.deleteComment({ commentId, userId });
            return res.json({ success: true });
        } catch (err) {
            if (err instanceof CommentServiceError) {
                return res.status(err.status).json({ message: err.message });
            }
            console.error('[Comments] deleteComment error:', err.message);
            return res.status(500).json({ message: 'Failed to delete comment.' });
        }
    };
}

module.exports = { CommentController };
