import { describe, expect, it, vi } from 'vitest';
import { MessagingService } from '../../../backend/src/services/MessagingService.cjs';
import { registerChatRoutes } from '../../../backend/src/routes/chat.routes.cjs';
import { messageAttachmentUpload } from '../../../backend/src/middleware/uploads.cjs';
import { sellerAPI } from '../../services/api.js';

const CONVERSATION_ID = 'conversation-1';
const BUYER_ID = 'buyer-1';
const SELLER_ID = 'seller-1';

function createMessagingService() {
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
  const io = { to: vi.fn(() => ({ emit: vi.fn() })) };
  const createNotification = vi.fn();
  const service = new MessagingService({
    chatRepository: repository,
    io,
    uuid: vi.fn(() => 'generated-id'),
    createNotification,
    resolveSenderRole: (user) => user?.role === 'seller' ? 'seller' : 'buyer',
    normalizeConversation: (row) => row,
    normalizeMessage: (row) => row,
    normalizeAttachment: (row) => row,
    normalizeParticipant: (row) => row,
    buildConversationSummary: (conversation) => conversation,
    mapUnreadCounts: vi.fn(),
  });

  return { repository, service, createNotification };
}

function attachmentFile(overrides = {}) {
  return {
    buffer: Buffer.from('test attachment'),
    originalname: 'proof.pdf',
    mimetype: 'application/pdf',
    size: 16,
    ...overrides,
  };
}

function createRouteCapture() {
  const routes = [];
  const app = {};
  for (const method of ['get', 'post', 'patch', 'delete']) {
    app[method] = (path, ...handlers) => routes.push({ method, path, handlers });
  }

  const auth = (req, res, next) => {
    if (!req.user) return res.status(401).json({ message: 'Authentication required' });
    return next();
  };
  const requireBuyerAccount = (req, res, next) =>
    req.user?.role === 'buyer' ? next() : res.status(403).json({ message: 'Buyer access required' });
  const requireSellerType = () => (req, res, next) =>
    req.user?.role === 'seller' ? next() : res.status(403).json({ message: 'Seller access required' });

  registerChatRoutes(app, {
    db: { query: vi.fn(async () => ({ rows: [] })) },
    auth,
    requireBuyerAccount,
    requireSellerType,
    uuid: vi.fn(() => 'route-id'),
    io: { to: vi.fn(() => ({ emit: vi.fn() })) },
    uploadFile: vi.fn(async () => '/public_uploads/test.pdf'),
    messageAttachmentUpload: { single: vi.fn(() => (req, res, next) => next()) },
    createNotification: vi.fn(),
    formatError: vi.fn(),
    resolveSenderRole: (user) => user?.role === 'seller' ? 'seller' : 'buyer',
  });

  return routes;
}

function responseDouble() {
  const response = { status: vi.fn(), json: vi.fn() };
  response.status.mockReturnValue(response);
  response.json.mockReturnValue(response);
  return response;
}

describe('chat attachment authorization and contract', () => {
  it('allows an authorized buyer attachment and returns the upload metadata expected by the UI', async () => {
    const { repository, service } = createMessagingService();
    const uploadFile = vi.fn(async () => '/public_uploads/conversation-1_proof.pdf');

    const result = await service.uploadAttachment({
      conversationId: CONVERSATION_ID,
      userId: BUYER_ID,
      user: { id: BUYER_ID, role: 'buyer' },
      file: attachmentFile(),
      uploadFile,
    });

    expect(result).toEqual({
      url: '/public_uploads/conversation-1_proof.pdf',
      fileName: 'proof.pdf',
      mimeType: 'application/pdf',
      size: 16,
      kind: 'file',
    });
    expect(repository.findBuyerConversation).toHaveBeenCalledWith(CONVERSATION_ID, BUYER_ID);
    expect(uploadFile).toHaveBeenCalledWith(
      expect.any(Buffer),
      'application/pdf',
      expect.stringMatching(/^attachments\/conversation-1\//),
    );
    expect(repository.findSellerConversation).not.toHaveBeenCalled();
  });

  it('allows an authorized seller attachment only in the seller-owned conversation', async () => {
    const { repository, service } = createMessagingService();

    const result = await service.uploadAttachment({
      conversationId: CONVERSATION_ID,
      userId: SELLER_ID,
      user: { id: SELLER_ID, role: 'seller' },
      file: attachmentFile({ originalname: 'photo.png', mimetype: 'image/png' }),
      uploadFile: vi.fn(async () => '/public_uploads/conversation-1_photo.png'),
    });

    expect(result.kind).toBe('image');
    expect(result.url).toBe('/public_uploads/conversation-1_photo.png');
    expect(repository.findSellerConversation).toHaveBeenCalledWith(CONVERSATION_ID, SELLER_ID);
    expect(repository.findBuyerConversation).not.toHaveBeenCalled();
  });

  it('rejects unauthenticated attachment requests at the route authentication boundary', () => {
    const routes = createRouteCapture();
    const attachmentRoutes = routes.filter(({ path }) => path.endsWith('/attachments'));

    expect(attachmentRoutes).toHaveLength(2);
    for (const route of attachmentRoutes) {
      const res = responseDouble();
      route.handlers[0]({ params: { id: CONVERSATION_ID } }, res, vi.fn());
      expect(res.status).toHaveBeenCalledWith(401);
    }
  });

  it('rejects a non-participant buyer and seller before storage is called', async () => {
    const { service } = createMessagingService();
    const uploadFile = vi.fn();

    await expect(service.uploadAttachment({
      conversationId: 'unrelated-conversation',
      userId: BUYER_ID,
      user: { id: BUYER_ID, role: 'buyer' },
      file: attachmentFile(),
      uploadFile,
    })).rejects.toMatchObject({ status: 404, message: 'Conversation not found' });

    await expect(service.uploadAttachment({
      conversationId: 'seller-2-conversation',
      userId: SELLER_ID,
      user: { id: SELLER_ID, role: 'seller' },
      file: attachmentFile(),
      uploadFile,
    })).rejects.toMatchObject({ status: 404, message: 'Conversation not found' });

    expect(uploadFile).not.toHaveBeenCalled();
  });

  it('keeps seller text messaging functional with the same seller ownership check', async () => {
    const { repository, service, createNotification } = createMessagingService();

    const result = await service.sendSellerMessage({
      conversationId: CONVERSATION_ID,
      sellerId: SELLER_ID,
      content: 'Thanks for your message.',
      user: { id: SELLER_ID, role: 'seller', name: 'Seller' },
    });

    expect(result.content).toBe('Thanks for your message.');
    expect(repository.findSellerConversation).toHaveBeenCalledWith(CONVERSATION_ID, SELLER_ID);
    expect(repository.createMessage).toHaveBeenCalledWith(expect.objectContaining({
      conversationId: CONVERSATION_ID,
      senderId: SELLER_ID,
    }));
    expect(createNotification).toHaveBeenCalledWith(
      BUYER_ID,
      'MESSAGE',
      'New Message',
      'You have a new message from Seller',
    );
  });

  it('registers separate buyer and seller attachment routes with role middleware', () => {
    const routes = createRouteCapture();
    const buyerRoute = routes.find(({ path }) => path === '/api/messages/conversations/:id/attachments');
    const sellerRoute = routes.find(({ path }) => path === '/api/seller/messages/conversations/:id/attachments');

    expect(buyerRoute?.method).toBe('post');
    expect(sellerRoute?.method).toBe('post');
    expect(buyerRoute?.handlers).toHaveLength(4);
    // The seller attachment route carries the SELLER_MESSAGING readiness guard
    // between role authorization and upload middleware; its placement is
    // asserted in storeHubReadinessRouteMapping.test.cjs.
    expect(sellerRoute?.handlers).toHaveLength(5);
  });

  it('generates the seller-prefixed attachment POST request used by the seller UI', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      status: 201,
      headers: { get: () => 'application/json' },
      json: async () => ({ url: '/public_uploads/test.pdf' }),
    });

    try {
      await sellerAPI.uploadConversationAttachment(CONVERSATION_ID, new File(['file'], 'proof.pdf', { type: 'application/pdf' }));
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining(`/api/seller/messages/conversations/${CONVERSATION_ID}/attachments`),
        expect.objectContaining({ method: 'POST', body: expect.any(FormData) }),
      );
    } finally {
      fetchSpy.mockRestore();
    }
  });
});

describe('message attachment validation controls', () => {
  it('retains the 20 MB single-file limit and rejects unsupported MIME types', () => {
    expect(messageAttachmentUpload.limits).toEqual({ fileSize: 20 * 1024 * 1024, files: 1 });

    const accepted = vi.fn();
    messageAttachmentUpload.fileFilter({}, { mimetype: 'image/png' }, accepted);
    expect(accepted).toHaveBeenCalledWith(null, true);

    const rejected = vi.fn();
    messageAttachmentUpload.fileFilter({}, { mimetype: 'application/x-executable' }, rejected);
    expect(rejected).toHaveBeenCalledWith(null, false);
  });
});
