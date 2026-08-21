import http from 'node:http';
import jwt from 'jsonwebtoken';
import { Server } from 'socket.io';
import { io as createClient } from 'socket.io-client';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';

process.env.JWT_SECRET = 'p1.4-test-secret';
const { initSockets } = await import('../../../backend/sockets/index.cjs');

const BUYER_ID = '00000000-0000-0000-0000-000000000001';
const SELLER_ID = '00000000-0000-0000-0000-000000000002';
const OTHER_ID = '00000000-0000-0000-0000-000000000003';
const CONVERSATION_ID = '00000000-0000-0000-0000-000000000010';
const ORDER_ID = '00000000-0000-0000-0000-000000000020';

function tokenFor(id, role) {
  return jwt.sign({ id, email: `${role}@example.test`, role }, process.env.JWT_SECRET);
}

function waitForEvent(socket, event, timeoutMs = 2000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, onEvent);
      reject(new Error(`Timed out waiting for ${event}`));
    }, timeoutMs);
    const onEvent = (payload) => {
      clearTimeout(timer);
      socket.off(event, onEvent);
      resolve(payload);
    };
    socket.on(event, onEvent);
  });
}

function waitForRoom(io, socketId, room) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const check = () => {
      const serverSocket = io.sockets.sockets.get(socketId);
      if (serverSocket?.rooms.has(room)) return resolve(true);
      if (Date.now() - started > 2000) return reject(new Error(`Room ${room} was not joined`));
      setTimeout(check, 10);
    };
    check();
  });
}

describe('Socket.IO P1.4 runtime recovery', () => {
  let httpServer;
  let io;
  let address;
  let messages;

  beforeAll(async () => {
    messages = [];
    const database = {
      query: async (sql, params = []) => {
        if (sql.includes('FROM conversations')) {
          const [conversationId, userId] = params;
          const permitted = conversationId === CONVERSATION_ID && [BUYER_ID, SELLER_ID].includes(userId);
          return { rowCount: permitted ? 1 : 0, rows: permitted ? [{ id: CONVERSATION_ID }] : [] };
        }
        if (sql.includes('FROM orders')) {
          const [orderId, userId] = params;
          const permitted = orderId === ORDER_ID && [BUYER_ID, SELLER_ID].includes(userId);
          return { rowCount: permitted ? 1 : 0, rows: permitted ? [{ id: ORDER_ID }] : [] };
        }
        if (sql.includes('INSERT INTO messages')) {
          const [id, conversationId, senderId, content] = params;
          const message = {
            id,
            conversation_id: conversationId,
            sender_id: senderId,
            content,
            created_at: new Date().toISOString(),
          };
          messages.push(message);
          return { rowCount: 1, rows: [message] };
        }
        return { rowCount: 1, rows: [] };
      },
    };

    httpServer = http.createServer();
    io = new Server(httpServer, { connectionStateRecovery: undefined });
    initSockets(io, { database });
    await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    address = `http://127.0.0.1:${httpServer.address().port}`;
  });

  afterAll(async () => {
    await new Promise((resolve) => io.close(resolve));
    await new Promise((resolve) => httpServer.close(resolve));
  });

  it('authenticates users, restores authorized rooms, persists messages, and rejects invalid access', async () => {
    const buyer = createClient(address, { auth: { token: tokenFor(BUYER_ID, 'buyer') }, transports: ['websocket'], reconnection: false });
    const seller = createClient(address, { auth: { token: tokenFor(SELLER_ID, 'seller') }, transports: ['websocket'], reconnection: false });
    const invalid = createClient(address, { auth: { token: 'invalid-token' }, transports: ['websocket'], reconnection: false });

    await Promise.all([waitForEvent(buyer, 'connect'), waitForEvent(seller, 'connect'), waitForEvent(invalid, 'connect_error')]);

    buyer.emit('conversation:join', CONVERSATION_ID);
    buyer.emit('order:join', ORDER_ID);
    seller.emit('conversation:join', CONVERSATION_ID);
    await Promise.all([
      waitForRoom(io, buyer.id, `user:${BUYER_ID}`),
      waitForRoom(io, buyer.id, `conv:${CONVERSATION_ID}`),
      waitForRoom(io, buyer.id, `order:${ORDER_ID}`),
      waitForRoom(io, seller.id, `user:${SELLER_ID}`),
      waitForRoom(io, seller.id, `conv:${CONVERSATION_ID}`),
    ]);

    const received = waitForEvent(seller, 'message:received');
    buyer.emit('message:send', { conversationId: CONVERSATION_ID, content: 'Realtime message' });
    const payload = await received;
    expect(payload.content).toBe('Realtime message');
    expect(messages).toHaveLength(1);

    const buyerReceived = waitForEvent(buyer, 'message:received');
    seller.emit('message:send', { conversationId: CONVERSATION_ID, content: 'Seller reply' });
    await expect(buyerReceived).resolves.toMatchObject({ content: 'Seller reply' });
    expect(messages).toHaveLength(2);

    seller.disconnect();
    buyer.emit('message:send', { conversationId: CONVERSATION_ID, content: 'Missed while offline' });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(messages).toHaveLength(3);

    await new Promise((resolve) => seller.connect().once('connect', resolve));
    seller.emit('conversation:join', CONVERSATION_ID);
    await waitForRoom(io, seller.id, `conv:${CONVERSATION_ID}`);
    // The persisted message exists, but the server emits no durable replay
    // when a new socket joins after the original event was missed.
    let replayed = false;
    seller.once('message:received', () => { replayed = true; });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(replayed).toBe(false);

    let buyerReceivedSellerNotification = false;
    const onUnexpectedBuyerNotification = () => { buyerReceivedSellerNotification = true; };
    buyer.on('notification_received', onUnexpectedBuyerNotification);
    const sellerNotification = waitForEvent(seller, 'notification_received');
    io.to(`user:${SELLER_ID}`).emit('notification_received', { id: 'seller-only', userId: SELLER_ID });
    await expect(sellerNotification).resolves.toMatchObject({ userId: SELLER_ID });
    await new Promise((resolve) => setTimeout(resolve, 25));
    expect(buyerReceivedSellerNotification).toBe(false);
    buyer.off('notification_received', onUnexpectedBuyerNotification);

    const originalBuyerSocketId = buyer.id;
    buyer.disconnect();
    await new Promise((resolve) => buyer.connect().once('connect', resolve));
    expect(buyer.id).not.toBe(originalBuyerSocketId);
    await waitForRoom(io, buyer.id, `user:${BUYER_ID}`);

    // Room restoration is authenticated and explicit; the server does not
    // silently restore conversation/order membership for a new socket.
    buyer.emit('conversation:join', CONVERSATION_ID);
    buyer.emit('order:join', ORDER_ID);
    await Promise.all([
      waitForRoom(io, buyer.id, `conv:${CONVERSATION_ID}`),
      waitForRoom(io, buyer.id, `order:${ORDER_ID}`),
    ]);

    const unauthorized = createClient(address, { auth: { token: tokenFor(OTHER_ID, 'other') }, transports: ['websocket'], reconnection: false });
    await waitForEvent(unauthorized, 'connect');
    const denied = waitForEvent(unauthorized, 'error');
    unauthorized.emit('conversation:join', CONVERSATION_ID);
    await expect(denied).resolves.toMatchObject({ message: 'Conversation access denied' });

    buyer.close();
    seller.close();
    invalid.close();
    unauthorized.close();
  });
});
