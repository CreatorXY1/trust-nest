import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const socket = {
    connected: true,
    on: vi.fn(),
    off: vi.fn(),
    emit: vi.fn(),
    disconnect: vi.fn(),
  };
  return { socket, io: vi.fn(() => socket) };
});

vi.mock('socket.io-client', () => ({ io: mocks.io }));

import { disconnectSocket, initSocket, socketEvents } from '../../services/socket';

describe('Socket.IO notification integration regression', () => {
  afterEach(() => {
    disconnectSocket();
    vi.clearAllMocks();
  });

  it('preserves authenticated initialization and existing message, typing, and order emitters', () => {
    initSocket('jwt-token');

    expect(mocks.io).toHaveBeenCalledWith('/', expect.objectContaining({
      auth: { token: 'jwt-token' },
      transports: ['websocket', 'polling'],
    }));

    socketEvents.joinConversation('conversation-1');
    socketEvents.sendMessage('conversation-1', 'Hello');
    socketEvents.typing('conversation-1', true);
    socketEvents.joinOrder('order-1');

    expect(mocks.socket.emit).toHaveBeenCalledWith('conversation:join', 'conversation-1');
    expect(mocks.socket.emit).toHaveBeenCalledWith('message:send', {
      conversationId: 'conversation-1',
      content: 'Hello',
    });
    expect(mocks.socket.emit).toHaveBeenCalledWith('typing', {
      conversationId: 'conversation-1',
      isTyping: true,
    });
    expect(mocks.socket.emit).toHaveBeenCalledWith('order:join', 'order-1');
  });
});
