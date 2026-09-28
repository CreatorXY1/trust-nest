'use strict';

class ChatRepository {
    constructor({ db }) {
        this.db = db;
    }

    async listBuyerConversations(buyerId) {
        const result = await this.db.query(
            `SELECT
                c.id,
                c.product_id,
                c.updated_at,
                CASE 
                    WHEN u.seller_can_sell = TRUE 
                     AND u.seller_type = 'business' 
                     AND TRIM(u.store_name) != '' 
                     AND u.store_name IS NOT NULL
                    THEN u.store_name
                    ELSE u.name
                END AS seller_name,
                u.id AS seller_id,
                u.email AS seller_email,
                u.avatar_url AS seller_avatar_url,
                u.is_verified AS seller_verified,
                p.name AS product_name,
                p.images AS product_images,
                (SELECT content FROM messages WHERE conversation_id = c.id ORDER BY created_at DESC LIMIT 1) AS last_message,
                (SELECT created_at FROM messages WHERE conversation_id = c.id ORDER BY created_at DESC LIMIT 1) AS last_at,
                (SELECT COUNT(*) FROM messages WHERE conversation_id = c.id AND sender_id != $1 AND is_read = false)::int AS unread
            FROM conversations c
            JOIN users u ON u.id = c.seller_id
            JOIN products p ON p.id = c.product_id
            WHERE c.buyer_id = $1
            ORDER BY c.updated_at DESC`,
            [buyerId]
        );
        return result.rows;
    }

    async listSellerConversations(scope) {
        const { sellerId, businessId } = typeof scope === 'object' && scope !== null ? scope : { sellerId: scope };
        const result = await this.db.query(
            `SELECT
                c.id,
                c.product_id,
                c.updated_at,
                u.name AS buyer_name,
                u.id AS buyer_id,
                u.email AS buyer_email,
                u.avatar_url AS buyer_avatar_url,
                p.name AS product_name,
                p.images AS product_images,
                (SELECT content FROM messages WHERE conversation_id = c.id ORDER BY created_at DESC LIMIT 1) AS last_message,
                (SELECT created_at FROM messages WHERE conversation_id = c.id ORDER BY created_at DESC LIMIT 1) AS last_at,
                (SELECT COUNT(*) FROM messages WHERE conversation_id = c.id AND sender_id != $1 AND is_read = false)::int AS unread
            FROM conversations c
            JOIN users u ON u.id = c.buyer_id
            JOIN products p ON p.id = c.product_id
            WHERE ${businessId ? "p.business_id = $1 AND p.product_origin = 'STORE_HUB_BUSINESS'" : 'c.seller_id = $1'}
            ORDER BY c.updated_at DESC`,
            [businessId || sellerId]
        );
        return result.rows;
    }

    async upsertConversation({ id, buyerId, sellerId, productId }) {
        const result = await this.db.query(
            `INSERT INTO conversations (id, buyer_id, seller_id, product_id, updated_at)
             VALUES ($1, $2, $3, $4, NOW())
             ON CONFLICT (buyer_id, seller_id, product_id)
             DO UPDATE SET updated_at = conversations.updated_at
             RETURNING *`,
            [id, buyerId, sellerId, productId]
        );
        return result.rows[0];
    }

    async findBuyerConversation(conversationId, buyerId) {
        const result = await this.db.query(
            'SELECT * FROM conversations WHERE id = $1 AND buyer_id = $2',
            [conversationId, buyerId]
        );
        return result.rows[0] ?? null;
    }

    async findSellerConversation(conversationId, scope) {
        const { sellerId, businessId } = typeof scope === 'object' && scope !== null ? scope : { sellerId: scope };
        const result = businessId
            ? await this.db.query(`SELECT c.* FROM conversations c JOIN products p ON p.id=c.product_id
                WHERE c.id=$1 AND p.business_id=$2 AND p.product_origin='STORE_HUB_BUSINESS'`,[conversationId,businessId])
            : await this.db.query('SELECT * FROM conversations WHERE id = $1 AND seller_id = $2',[conversationId,sellerId]);
        return result.rows[0] ?? null;
    }

    async touchConversation(conversationId) {
        await this.db.query(
            'UPDATE conversations SET updated_at = NOW() WHERE id = $1',
            [conversationId]
        );
    }

    async listBuyerConversationMessages(conversationId, buyerId) {
        const result = await this.db.query(
            `SELECT
                m.id,
                m.conversation_id,
                m.sender_id,
                m.content,
                m.attachment_url,
                m.edited_at,
                m.deleted_at,
                m.created_at,
                CASE WHEN m.sender_id = $2 THEN 'buyer' ELSE 'seller' END AS sender_role,
                u.avatar_url AS sender_avatar_url,
                u.name AS sender_name
            FROM messages m
            JOIN users u ON u.id = m.sender_id
            WHERE m.conversation_id = $1
            ORDER BY m.created_at ASC
            LIMIT 200`,
            [conversationId, buyerId]
        );
        return result.rows;
    }

    async listSellerConversationMessages(conversationId, actorId) {
        const result = await this.db.query(
            `SELECT
                m.id,
                m.conversation_id,
                m.sender_id,
                m.content,
                m.attachment_url,
                m.edited_at,
                m.deleted_at,
                m.created_at,
                CASE WHEN m.sender_id = $2 THEN 'seller' ELSE 'buyer' END AS sender_role,
                u.avatar_url AS sender_avatar_url,
                u.name AS sender_name
            FROM messages m
            JOIN users u ON u.id = m.sender_id
            WHERE m.conversation_id = $1
            ORDER BY m.created_at ASC
            LIMIT 200`,
            [conversationId, actorId]
        );
        return result.rows;
    }

    async markBuyerMessagesRead(conversationId, buyerId) {
        await this.db.query(
            'UPDATE messages SET is_read = true WHERE conversation_id = $1 AND sender_id != $2 AND is_read = false',
            [conversationId, buyerId]
        );
    }

    async markSellerMessagesRead(conversationId, actorId) {
        await this.db.query(
            'UPDATE messages SET is_read = true WHERE conversation_id = $1 AND sender_id != $2 AND is_read = false',
            [conversationId, actorId]
        );
    }

    async createMessage({ id, conversationId, senderId, content }) {
        const result = await this.db.query(
            `INSERT INTO messages (id, conversation_id, sender_id, content)
             VALUES ($1, $2, $3, $4)
             RETURNING id, conversation_id, sender_id, content, created_at`,
            [id, conversationId, senderId, content]
        );
        return result.rows[0];
    }

    async createAttachmentMessage({ id, conversationId, senderId, attachmentUrl }) {
        const result = await this.db.query(
            `INSERT INTO messages (id, conversation_id, sender_id, content, attachment_url)
             VALUES ($1, $2, $3, '', $4)
             RETURNING id, conversation_id, sender_id, content, attachment_url, created_at`,
            [id, conversationId, senderId, attachmentUrl]
        );
        return result.rows[0];
    }

    async findMessageById(messageId) {
        const result = await this.db.query(
            'SELECT * FROM messages WHERE id = $1',
            [messageId]
        );
        return result.rows[0] ?? null;
    }

    async findMessageByIdWithSender(messageId) {
        const result = await this.db.query(
            `SELECT
                m.*,
                u.avatar_url AS sender_avatar_url,
                u.name AS sender_name
            FROM messages m
            JOIN users u ON u.id = m.sender_id
            WHERE m.id = $1`,
            [messageId]
        );
        return result.rows[0] ?? null;
    }

    async updateMessageContent(messageId, content) {
        const result = await this.db.query(
            `UPDATE messages
             SET content = $2, edited_at = NOW()
             WHERE id = $1
             RETURNING *`,
            [messageId, content]
        );
        return result.rows[0];
    }

    async softDeleteMessage(messageId) {
        const result = await this.db.query(
            `UPDATE messages
             SET deleted_at = NOW()
             WHERE id = $1
             RETURNING *`,
            [messageId]
        );
        return result.rows[0];
    }
}

module.exports = { ChatRepository };
