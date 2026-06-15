const jwt = require('jsonwebtoken');
const { db } = require('../db.cjs');
const { v4: uuid } = require('uuid');
const utils = require('../utils.cjs');

const JWT_SECRET = process.env.JWT_SECRET ?? 'dev-secret-change-in-prod';

function initSockets(io) {
    io.use((socket, next) => {
        const token = socket.handshake.auth?.token;
        if (!token) return next(new Error('Unauthorized'));
        try {
            socket.user = jwt.verify(token, JWT_SECRET);
            next();
        } catch {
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
        // Join trading personal room for trading notifications
        socket.join(`trading:user:${socket.user.id}`);

        socket.on('conversation:join', (convId) => {
            socket.join(`conv:${convId}`);
        });
        socket.on('conversation:leave', (convId) => {
            socket.leave(`conv:${convId}`);
        });

        socket.on('trading:join_chat', (conversationId) => {
            socket.join(`trading:chat:${conversationId}`);
        });
        socket.on('trading:leave_chat', (conversationId) => {
            socket.leave(`trading:chat:${conversationId}`);
        });

        socket.on('message:send', async ({ conversationId, content }) => {
            if (!content?.trim()) return;
            try {
                const msgId = uuid();
                await db.query(
                    'INSERT INTO messages (id,conversation_id,sender_id,content) VALUES ($1,$2,$3,$4)',
                    [msgId, conversationId, socket.user.id, content.trim()]
                );
                await db.query('UPDATE conversations SET updated_at=NOW() WHERE id=$1', [conversationId]);
                io.to(`conv:${conversationId}`).emit('message:received', {
                    id: msgId,
                    conversationId,
                    senderId: socket.user.id,
                    senderRole: utils.resolveSenderRole(socket.user),
                    content: content.trim(),
                    createdAt: new Date().toISOString(),
                });
            } catch (err) {
                socket.emit('error', { message: 'Failed to send message' });
            }
        });

        socket.on('typing', ({ conversationId, isTyping }) => {
            socket.to(`conv:${conversationId}`).emit('typing', { conversationId, isTyping, userId: socket.user.id });
        });

        socket.on('order:join', (orderId) => socket.join(`order:${orderId}`));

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
