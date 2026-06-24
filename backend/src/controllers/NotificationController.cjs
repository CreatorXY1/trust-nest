'use strict';

class NotificationController {
    constructor({ notificationService }) {
        this.notificationService = notificationService;
    }

    listNotifications = async (req, res) => {
        try {
            const notifications = await this.notificationService.listNotifications(req.user.id);
            return res.json({ notifications });
        } catch (err) {
            console.error('[GetNotifications]', err);
            return res.status(500).json({ message: 'Failed to load notifications.' });
        }
    };

    markNotificationRead = async (req, res) => {
        try {
            const payload = await this.notificationService.markNotificationRead(req.params.id, req.user.id);
            return res.json(payload);
        } catch (err) {
            console.error('[MarkNotificationRead]', err);
            return res.status(500).json({ message: 'Failed to update notification.' });
        }
    };

    markAllNotificationsRead = async (req, res) => {
        try {
            const payload = await this.notificationService.markAllNotificationsRead(req.user.id);
            return res.json(payload);
        } catch (err) {
            console.error('[MarkAllNotificationsRead]', err);
            return res.status(500).json({ message: 'Failed to update notifications.' });
        }
    };

    getUnreadCount = async (req, res) => {
        try {
            const payload = await this.notificationService.getUnreadCount(req.user.id);
            return res.json(payload);
        } catch (err) {
            console.error('[GetUnreadNotificationsCount]', err);
            return res.status(500).json({ message: 'Failed to load notifications count.' });
        }
    };
}

module.exports = { NotificationController };
