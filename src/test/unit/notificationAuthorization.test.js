import { describe, expect, it, vi } from 'vitest';
import { registerNotificationRoutes } from '../../../backend/src/routes/notification.routes.cjs';
import { NotificationRepository } from '../../../backend/src/repositories/NotificationRepository.cjs';
import { auth } from '../../../backend/middleware/auth.cjs';

function routeCapture() {
  const routes = [];
  const app = {};
  for (const method of ['get', 'patch']) {
    app[method] = (path, ...handlers) => routes.push({ method, path, handlers });
  }
  return { app, routes };
}

function responseDouble() {
  const response = { status: vi.fn(), json: vi.fn() };
  response.status.mockReturnValue(response);
  response.json.mockReturnValue(response);
  return response;
}

describe('notification authorization boundaries', () => {
  it('places authenticated middleware before every notification route', () => {
    const { app, routes } = routeCapture();
    const authSpy = vi.fn();
    registerNotificationRoutes(app, { auth: authSpy, db: { query: vi.fn() } });

    expect(routes).toHaveLength(4);
    expect(routes.every(({ handlers }) => handlers[0] === authSpy)).toBe(true);
  });

  it('returns 401 before database access when a notification request has no bearer token', async () => {
    const response = responseDouble();
    await auth({ headers: {} }, response, vi.fn());

    expect(response.status).toHaveBeenCalledWith(401);
    expect(response.json).toHaveBeenCalledWith({ message: 'Authentication required' });
  });

  it('binds list, unread-count, and mark-read SQL to the authenticated user id', async () => {
    const db = { query: vi.fn()
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ count: 0 }] })
      .mockResolvedValueOnce({ rows: [] }) };
    const repository = new NotificationRepository({ db });

    await repository.listForUser('buyer-1');
    await repository.countUnread('buyer-1');
    await repository.markRead('seller-notification', 'buyer-1');

    expect(db.query).toHaveBeenNthCalledWith(1, expect.stringContaining('WHERE user_id = $1'), ['buyer-1']);
    expect(db.query).toHaveBeenNthCalledWith(2, expect.stringContaining('WHERE user_id = $1'), ['buyer-1']);
    expect(db.query).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining('WHERE id = $1 AND user_id = $2'),
      ['seller-notification', 'buyer-1'],
    );
  });

  it('preserves the persisted MESSAGE notification contract and sender content for the recipient', async () => {
    const persistedNotification = {
      id: 'notification-1',
      user_id: 'buyer-1',
      type: 'MESSAGE',
      title: 'New Message',
      message: 'You have a new message from Acme Store',
      data: null,
      is_read: false,
      read_at: null,
      created_at: '2026-08-19T01:00:00.000Z',
    };
    const db = { query: vi.fn().mockResolvedValue({ rows: [persistedNotification] }) };
    const repository = new NotificationRepository({ db });

    await expect(repository.listForUser('buyer-1')).resolves.toEqual([persistedNotification]);
    expect(db.query).toHaveBeenCalledWith(
      expect.stringContaining('WHERE user_id = $1'),
      ['buyer-1'],
    );
  });
});
