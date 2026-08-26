const jwt = require('jsonwebtoken');
const { db } = require('../db.cjs');
const { v4: uuid } = require('uuid');
const utils = require('../utils.cjs');
const { createSecurityLogger } = require('../src/middleware/security.cjs');

const JWT_SECRET = process.env.JWT_SECRET ?? 'dev-secret-change-in-prod';
const JWT_ISSUER = process.env.JWT_ISSUER ?? '';
const JWT_AUDIENCE = process.env.JWT_AUDIENCE ?? '';
const securityLogger = createSecurityLogger({ logger: console });

function initSockets(io, {
    database = db,
    isTokenRevoked = async () => false,
    businessRepository = null,
} = {}) {
    async function isConversationParticipant(conversationId, userId) {
        const result = await database.query(
            `SELECT 1
               FROM conversations
              WHERE id = $1
                AND (buyer_id = $2 OR seller_id = $2)`,
            [conversationId, userId]
        );
        return result.rowCount > 0;
    }

    async function canAccessOrder(orderId, userId, role) {
        if (String(role).toLowerCase() === 'admin') return true;
        const result = await database.query(
            `SELECT 1
               FROM orders o
              WHERE o.id = $1
                AND (
                    o.buyer_id = $2
                    OR EXISTS (
                        SELECT 1
                          FROM order_items oi
                         WHERE oi.order_id = o.id
                           AND oi.seller_id = $2
                    )
                )`,
            [orderId, userId]
        );
        return result.rowCount > 0;
    }

    io.use(async (socket, next) => {
        const token = socket.handshake.auth?.token;
        const req = socket.request ?? {};
        req.method = 'SOCKET';
        req.originalUrl = '/socket.io';
        if (!token) {
            securityLogger.warn('socket_missing_token', req);
            return next(new Error('Unauthorized'));
        }
        try {
            const decoded = jwt.verify(token, JWT_SECRET, {
                ...(JWT_ISSUER ? { issuer: JWT_ISSUER } : {}),
                ...(JWT_AUDIENCE ? { audience: JWT_AUDIENCE } : {}),
            });
            if (await isTokenRevoked(token)) {
                securityLogger.warn('socket_revoked_token', req);
                return next(new Error('Invalid or expired token'));
            }

            socket.user = decoded;
            if (String(decoded.role).toLowerCase() === 'seller' && businessRepository) {
                const memberships = await businessRepository.findActiveMembershipsForUser(decoded.id);
                if (!memberships.length) {
                    securityLogger.warn('socket_seller_membership_missing', req, { userId: decoded.id });
                    return next(new Error('Seller membership is inactive'));
                }

                const requestedBusinessId = decoded.businessId ?? null;
                let selected = requestedBusinessId
                    ? memberships.find((membership) => String(membership.business_id) === String(requestedBusinessId))
                    : null;

                if (requestedBusinessId && !selected) {
                    securityLogger.warn('socket_seller_business_denied', req, {
                        userId: decoded.id,
                        businessId: requestedBusinessId,
                    });
                    return next(new Error('Seller business is not authorized'));
                }
                if (!selected && memberships.length > 1) {
                    securityLogger.warn('socket_seller_business_selection_required', req, { userId: decoded.id });
                    return next(new Error('Select a seller business before connecting'));
                }

                selected ??= memberships[0];
                socket.user = {
                    ...decoded,
                    membershipId: selected.membership_id,
                    businessId: selected.business_id,
                    membershipRole: selected.membership_role,
                    sellerAccountId: selected.seller_account_id,
                };
                socket.currentBusiness = selected;
            }

            socket.sellerResourceOwnerId = String(decoded.role).toLowerCase() === 'seller'
                ? (socket.user.sellerAccountId || socket.user.id)
                : socket.user.id;
            next();
        } catch (err) {
            securityLogger.warn('socket_invalid_token', req);
            next(new Error('Invalid token'));
        }
    });

    io.on('connection', (socket) => {
        try {
            console.log(`[Socket] ${socket.user.email} connected (${socket.id})`);
        } catch (_) {
            console.log(`[Socket] unknown user connected (${socket.id})`);
        }

        // Join user's personal room
        socket.join(`user:${socket.user.id}`);
        if (socket.sellerResourceOwnerId !== socket.user.id) {
            socket.join(`user:${socket.sellerResourceOwnerId}`);
        }

        socket.on('conversation:join', async (convId) => {
            if (!await isConversationParticipant(convId, socket.sellerResourceOwnerId)) {
                securityLogger.warn('socket_conversation_access_denied', socket.request, { conversationId: convId, userId: socket.user.id });
                return socket.emit('error', { message: 'Conversation access denied' });
            }
            socket.join(`conv:${convId}`);
        });
        socket.on('conversation:leave', (convId) => {
            socket.leave(`conv:${convId}`);
        });

        socket.on('message:send', async ({ conversationId, content }) => {
            const normalizedContent = String(content || '').trim();
            if (!conversationId || !normalizedContent || normalizedContent.length > 5000) return;
            try {
                if (!await isConversationParticipant(conversationId, socket.sellerResourceOwnerId)) {
                    securityLogger.warn('socket_message_access_denied', socket.request, { conversationId, userId: socket.user.id });
                    return socket.emit('error', { message: 'Conversation access denied' });
                }
                const msgId = uuid();
                await database.query(
                    'INSERT INTO messages (id,conversation_id,sender_id,content) VALUES ($1,$2,$3,$4)',
                    [msgId, conversationId, socket.sellerResourceOwnerId, normalizedContent]
                );
                await database.query('UPDATE conversations SET updated_at=NOW() WHERE id=$1', [conversationId]);
                io.to(`conv:${conversationId}`).emit('message:received', {
                    id: msgId,
                    conversationId,
                    senderId: socket.sellerResourceOwnerId,
                    senderRole: utils.resolveSenderRole(socket.user),
                    content: normalizedContent,
                    createdAt: new Date().toISOString(),
                });
            } catch (err) {
                socket.emit('error', { message: 'Failed to send message' });
            }
        });

        socket.on('typing', async ({ conversationId, isTyping }) => {
            if (!await isConversationParticipant(conversationId, socket.sellerResourceOwnerId)) return;
            socket.to(`conv:${conversationId}`).emit('typing', { conversationId, isTyping, userId: socket.sellerResourceOwnerId });
        });

        socket.on('order:join', async (orderId) => {
            if (!await canAccessOrder(orderId, socket.sellerResourceOwnerId, socket.user.role)) {
                securityLogger.warn('socket_order_access_denied', socket.request, { orderId, userId: socket.user.id, role: socket.user.role });
                return socket.emit('error', { message: 'Order access denied' });
            }
            socket.join(`order:${orderId}`);
        });

        socket.on('disconnect', () => {
            try {
                console.log(`[Socket] ${socket.user.email} disconnected`);
            } catch (_) {
                console.log(`[Socket] anonymous socket disconnected`);
            }
        });
    });
}

module.exports = { initSockets };
