import { describe, expect, it, vi } from 'vitest';
import { MessagingService } from '../../../backend/src/services/MessagingService.cjs';

const BUYER_ID = 'buyer-1';
const SELLER_ID = 'seller-1';
const CONVERSATION_ID = 'conversation-1';

function createService() {
  const repository = {
    findBuyerConversation: vi.fn(async (conversationId, userId) =>
      conversationId === CONVERSATION_ID && userId === BUYER_ID
        ? { id: CONVERSATION_ID, buyer_id: BUYER_ID, seller_id: SELLER_ID }
        : null),
    findSellerConversation: vi.fn(async (conversationId, userId) =>
      conversationId === CONVERSATION_ID && userId === SELLER_ID
        ? { id: CONVERSATION_ID, buyer_id: BUYER_ID, seller_id: SELLER_ID }
        : null),
    createMessage: vi.fn(async ({ id, conversationId, senderId, content }) => ({
      id,
      conversation_id: conversationId,
      sender_id: senderId,
      content,
      created_at: '2026-08-19T00:00:00.000Z',
    })),
    touchConversation: vi.fn(),
  };
  const emitted = [];
  const io = {
    to: vi.fn((room) => ({
      emit: vi.fn((event, payload) => emitted.push({ room, event, payload })),
    })),
  };
  const createNotification = vi.fn();
  const service = new MessagingService({
    chatRepository: repository,
    io,
    uuid: vi.fn(() => 'message-1'),
    createNotification,
    resolveSenderRole: (user) => user?.role === 'seller' ? 'seller' : 'buyer',
    normalizeConversation: (row) => row,
    normalizeMessage: (row) => row,
    normalizeAttachment: (row) => row,
    normalizeParticipant: (row) => row,
    buildConversationSummary: (row) => row,
    mapUnreadCounts: vi.fn(),
  });

  return { repository, service, createNotification, emitted };
}

describe('message notification sender identity', () => {
  it('creates a seller-to-buyer notification from the authenticated seller identity', async () => {
    const { service, createNotification, emitted } = createService();

    const result = await service.sendSellerMessage({
      conversationId: CONVERSATION_ID,
      sellerId: SELLER_ID,
      content: 'Your order is ready.',
      user: { id: SELLER_ID, role: 'seller', name: 'Acme Store' },
    });

    expect(result.sender_name).toBe('Acme Store');
    expect(createNotification).toHaveBeenCalledWith(
      BUYER_ID,
      'MESSAGE',
      'New Message',
      'You have a new message from Acme Store',
    );
    expect(createNotification.mock.calls[0][3]).not.toContain('undefined');
    expect(emitted).toContainEqual(expect.objectContaining({
      room: `conv:${CONVERSATION_ID}`,
      event: 'message:received',
    }));
  });

  it('creates a buyer-to-seller notification without leaking the recipient identity', async () => {
    const { service, createNotification } = createService();

    const result = await service.sendBuyerMessage({
      conversationId: CONVERSATION_ID,
      buyerId: BUYER_ID,
      content: 'Can you confirm delivery?',
      user: { id: BUYER_ID, role: 'buyer', name: 'Jane Buyer' },
    });

    expect(result.sender_name).toBe('Jane Buyer');
    expect(createNotification).toHaveBeenCalledWith(
      SELLER_ID,
      'MESSAGE',
      'New Message',
      'You have a new message from Jane Buyer',
    );
    expect(createNotification.mock.calls[0][3]).not.toContain('Acme Store');
    expect(createNotification.mock.calls[0][3]).not.toContain('undefined');
  });

  it('does not persist or notify when the authenticated sender identity is absent', async () => {
    const { service, repository, createNotification } = createService();

    await expect(service.sendSellerMessage({
      conversationId: CONVERSATION_ID,
      sellerId: SELLER_ID,
      content: 'Identity must be present.',
      user: { id: SELLER_ID, role: 'seller' },
    })).rejects.toMatchObject({ code: 'SENDER_IDENTITY_UNAVAILABLE' });

    expect(repository.createMessage).not.toHaveBeenCalled();
    expect(createNotification).not.toHaveBeenCalled();
  });
});
