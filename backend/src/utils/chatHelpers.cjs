'use strict';

function normalizeConversation(row) {
    return {
        id: row.id,
        productId: row.product_id,
        updatedAt: row.updated_at,
        name: row.name,
        sellerId: row.seller_id,
        email: row.email,
        avatarUrl: row.avatar_url,
        productName: row.product_name,
        productImages: row.product_images,
        lastMessage: row.last_message,
        lastAt: row.last_at,
        unread: row.unread
    };
}

function normalizeMessage(row) {
    return {
        id: row.id,
        conversationId: row.conversation_id,
        senderId: row.sender_id,
        content: row.content,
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