'use strict';

class NotificationRepository {
    constructor({ db }) {
        this.db = db;
    }

    async listForUser(userId) {
        const result = await this.db.query(
            `SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50`,
            [userId]
        );
        return result.rows;
    }

    async markRead(notificationId, userId) {
        await this.db.query(
            `UPDATE notifications SET is_read = TRUE, read_at = NOW() WHERE id = $1 AND user_id = $2`,
            [notificationId, userId]
        );
    }

    async markAllRead(userId) {
        await this.db.query(
            `UPDATE notifications SET is_read = TRUE, read_at = NOW() WHERE user_id = $1 AND is_read = FALSE`,
            [userId]
        );
    }

    async countUnread(userId) {
        const result = await this.db.query(
            `SELECT COUNT(*)::int as count FROM notifications WHERE user_id = $1 AND is_read = FALSE`,
            [userId]
        );
        return result.rows[0];
    }
}

module.exports = { NotificationRepository };
