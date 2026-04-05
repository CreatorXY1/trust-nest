import { io } from 'socket.io-client';

let socket = null;

export function initSocket(token) {
    if (socket) socket.disconnect();

    socket = io('/', {
        auth: { token },
        transports: ['websocket', 'polling'],
        reconnectionAttempts: 5,
        reconnectionDelay: 2000,
    });

    socket.on('connect', () => {
        console.log('[Socket] Connected:', socket.id);
    });

    socket.on('disconnect', (reason) => {
        console.log('[Socket] Disconnected:', reason);
    });

    socket.on('connect_error', (err) => {
        console.error('[Socket] Error:', err.message);
    });

    return socket;
}

export function getSocket() {
    return socket;
}

export function disconnectSocket() {
    if (socket) {
        socket.disconnect();
        socket = null;
    }
}

// ── Event emitters ─────────────────────────────────────────
export const socketEvents = {
    joinConversation: (convId) => socket?.emit('conversation:join', convId),
    leaveConversation: (convId) => socket?.emit('conversation:leave', convId),
    sendMessage: (convId, content) =>
        socket?.emit('message:send', { conversationId: convId, content }),
    typing: (convId, isTyping) =>
        socket?.emit('typing', { conversationId: convId, isTyping }),
    joinOrder: (orderId) => socket?.emit('order:join', orderId),
};