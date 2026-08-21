import { io } from 'socket.io-client';

let socket = null;
const joinedConversations = new Set();
const joinedOrders = new Set();

function restoreJoinedRooms() {
    if (!socket?.connected) return;

    joinedConversations.forEach((conversationId) => {
        socket.emit('conversation:join', conversationId);
    });
    joinedOrders.forEach((orderId) => {
        socket.emit('order:join', orderId);
    });
}

export function initSocket(token) {
    if (socket) socket.disconnect();
    joinedConversations.clear();
    joinedOrders.clear();

    socket = io('/', {
        auth: { token },
        transports: ['websocket', 'polling'],
        reconnectionAttempts: 5,
        reconnectionDelay: 2000,
    });

    socket.on('connect', () => {
        console.log('[Socket] Connected:', socket.id);
        restoreJoinedRooms();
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
    joinedConversations.clear();
    joinedOrders.clear();
}

// ── Event emitters ─────────────────────────────────────────
export const socketEvents = {
    joinConversation: (convId) => {
        if (convId == null) return;
        const id = String(convId);
        joinedConversations.add(id);
        socket?.emit('conversation:join', id);
    },
    leaveConversation: (convId) => {
        if (convId == null) return;
        const id = String(convId);
        joinedConversations.delete(id);
        socket?.emit('conversation:leave', id);
    },
    sendMessage: (convId, content) =>
        socket?.emit('message:send', { conversationId: convId, content }),
    typing: (convId, isTyping) =>
        socket?.emit('typing', { conversationId: convId, isTyping }),
    joinOrder: (orderId) => {
        if (orderId == null) return;
        const id = String(orderId);
        joinedOrders.add(id);
        socket?.emit('order:join', id);
    },
};
