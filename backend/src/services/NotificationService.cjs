'use strict';

class NotificationService {
    constructor({ notificationRepository }) {
        this.notificationRepository = notificationRepository;
    }

    async listNotifications(userId) {
        return this.notificationRepository.listForUser(userId);
    }

    async markNotificationRead(notificationId, userId) {
        await this.notificationRepository.markRead(notificationId, userId);
        return { success: true };
    }

    async markAllNotificationsRead(userId) {
        await this.notificationRepository.markAllRead(userId);
        return { success: true };
    }

    async getUnreadCount(userId) {
        return this.notificationRepository.countUnread(userId);
    }
}

module.exports = { NotificationService };
