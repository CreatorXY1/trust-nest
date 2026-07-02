'use strict';

function normalizeConversation(row) {
    if (!row) return null;
    return {
        id: row.id,
        product_id: row.product_id,
        updated_at: row.updated_at,
        // Buyer-side list properties
        seller_name: row.seller_name,
        seller_email: row.seller_email,
        seller_avatar_url: row.seller_avatar_url,
        seller_verified: row.seller_verified,
        // Seller-side list properties
        buyer_name: row.buyer_name,
        buyer_email: row.buyer_email,
        buyer_avatar_url: row.buyer_avatar_url,
        // Common/Product details
        product_name: row.product_name,
        product_images: row.product_images,
        last_message: row.last_message,
        last_at: row.last_at,
        unread: row.unread,
        // camelCase fallback compatibility
        productId: row.product_id,
        updatedAt: row.updated_at,
        lastMessage: row.last_message,
        lastAt: row.last_at,
        // General fallback mappings
        name: row.seller_name || row.buyer_name || row.name,
        email: row.seller_email || row.buyer_email || row.email,
        avatarUrl: row.seller_avatar_url || row.buyer_avatar_url || row.avatar_url,
    };
}

function normalizeMessage(row) {
    if (!row) return null;
    return {
        id: row.id,
        conversation_id: row.conversation_id,
        sender_id: row.sender_id,
        content: row.content,
        sender_role: row.sender_role,
        sender_avatar_url: row.sender_avatar_url,
        sender_name: row.sender_name,
        attachment_url: row.attachment_url,
        edited_at: row.edited_at,
        deleted_at: row.deleted_at,
        created_at: row.created_at,
        // camelCase compatibility
        conversationId: row.conversation_id,
        senderId: row.sender_id,
        senderRole: row.sender_role,
        senderAvatarUrl: row.sender_avatar_url,
        senderName: row.sender_name,
        attachmentUrl: row.attachment_url,
        editedAt: row.edited_at,
        deletedAt: row.deleted_at,
        createdAt: row.created_at
    };
}

function normalizeAttachment(row) {
    return {
        id: row.id,
        senderId: row.sender_id,
        content: row.content,
        attachmentUrl: row.attachment_url,
        createdAt: row.created_at,
        conversationId: row.conversation_id
    };
}

function normalizeParticipant(row) {
    return {
        id: row.id,
        name: row.name,
        email: row.email,
        avatarUrl: row.avatar_url,
        role: row.role
    };
}

function buildConversationSummary(conversation, lastMessage, unreadCount) {
    return {
        ...conversation,
        lastMessage,
        unread: unreadCount
    };
}

function mapUnreadCounts(rows) {
    const map = new Map();
    for (const row of rows) {
        map.set(row.id, row.unread);
    }
    return map;
}

module.exports = {
    normalizeConversation,
    normalizeMessage,
    normalizeAttachment,
    normalizeParticipant,
    buildConversationSummary,
    mapUnreadCounts
};