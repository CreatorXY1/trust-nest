import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const socket = {
    connected: true,
    id: 'socket-1',
    handlers: new Map(),
    on: vi.fn((event, handler) => socket.handlers.set(event, handler)),
    off: vi.fn((event, handler) => {
      if (socket.handlers.get(event) === handler) socket.handlers.delete(event);
    }),
    emit: vi.fn(),
    disconnect: vi.fn(),
  };
  return { socket, io: vi.fn(() => socket) };
});

vi.mock('socket.io-client', () => ({ io: mocks.io }));

import { disconnectSocket, initSocket, socketEvents } from '../../services/socket';

describe('Socket.IO reconnect recovery', () => {
  beforeEach(() => {
    disconnectSocket();
    mocks.socket.handlers.clear();
    mocks.socket.emit.mockClear();
    mocks.socket.disconnect.mockClear();
    mocks.io.mockClear();
  });

  it('restores tracked conversation and order rooms after a new connection', () => {
    initSocket('jwt-token');
    socketEvents.joinConversation('conversation-1');
    socketEvents.joinOrder('order-1');
    mocks.socket.emit.mockClear();

    mocks.socket.handlers.get('connect')();

    expect(mocks.socket.emit).toHaveBeenCalledWith('conversation:join', 'conversation-1');
    expect(mocks.socket.emit).toHaveBeenCalledWith('order:join', 'order-1');
  });

  it('does not restore rooms that were explicitly left or another user session', () => {
    initSocket('first-token');
    socketEvents.joinConversation('conversation-1');
    socketEvents.joinOrder('order-1');
    socketEvents.leaveConversation('conversation-1');
    mocks.socket.emit.mockClear();

    initSocket('second-token');
    mocks.socket.handlers.get('connect')();

    expect(mocks.socket.emit).not.toHaveBeenCalledWith('conversation:join', 'conversation-1');
    expect(mocks.socket.emit).not.toHaveBeenCalledWith('order:join', 'order-1');
    expect(mocks.io).toHaveBeenLastCalledWith('/', expect.objectContaining({ auth: { token: 'second-token' } }));
  });
});
