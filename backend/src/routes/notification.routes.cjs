'use strict';

const { NotificationController } = require('../controllers/NotificationController.cjs');
const { NotificationRepository } = require('../repositories/NotificationRepository.cjs');
const { NotificationService } = require('../services/NotificationService.cjs');

function createNotificationController(deps) {
    const notificationRepository = new NotificationRepository({ db: deps.db });
    const notificationService = new NotificationService({ notificationRepository });
    return new NotificationController({ notificationService });
}

function registerNotificationRoutes(app, deps) {
    const controller = createNotificationController(deps);
    const { auth } = deps;

    app.get('/api/notifications', auth, controller.listNotifications);
    app.patch('/api/notifications/:id/read', auth, controller.markNotificationRead);
    app.patch('/api/notifications/read-all', auth, controller.markAllNotificationsRead);
    app.get('/api/notifications/unread-count', auth, controller.getUnreadCount);
}

module.exports = { createNotificationController, registerNotificationRoutes };
