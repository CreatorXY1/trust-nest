'use strict';

const { CommentController } = require('../controllers/CommentController.cjs');
const { CommentRepository } = require('../repositories/CommentRepository.cjs');
const { CommentService } = require('../services/CommentService.cjs');

function createCommentController(deps) {
    const commentRepository = new CommentRepository({ db: deps.db });
    const commentService = new CommentService({
        commentRepository,
        uuid:         deps.uuid,
        sanitizeText: deps.sanitizeText,
    });
    return new CommentController({ commentService });
}

function registerCommentRoutes(app, deps) {
    const controller = createCommentController(deps);
    const { auth } = deps;

    // Public: anyone can read comments on a product
    app.get('/api/products/:id/comments', controller.listComments);

    // Authenticated: any logged-in user may post or delete their own comment
    app.post('/api/products/:id/comments', auth, controller.createComment);
    app.delete('/api/comments/:commentId', auth, controller.deleteComment);
}

module.exports = { createCommentController, registerCommentRoutes };
