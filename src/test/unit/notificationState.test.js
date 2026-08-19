import { describe, expect, it } from 'vitest';
import { mergeNotifications, normalizeNotification } from '../../services/notifications';

const row = (overrides = {}) => normalizeNotification({
  id: 'notification-1',
  user_id: 'user-1',
  type: 'GENERAL',
  title: 'Hello',
  message: 'Welcome',
  is_read: false,
  created_at: '2026-08-19T01:00:00.000Z',
  ...overrides,
});

describe('notification state normalization', () => {
  it('normalizes API rows and realtime camel-case payloads to one client contract', () => {
    expect(row()).toMatchObject({
      id: 'notification-1',
      userId: 'user-1',
      isRead: false,
      createdAt: '2026-08-19T01:00:00.000Z',
    });
    expect(normalizeNotification({
      id: 'notification-2',
      userId: 'user-1',
      isRead: true,
      createdAt: '2026-08-19T02:00:00.000Z',
    })).toMatchObject({ id: 'notification-2', userId: 'user-1', isRead: true });
  });

  it('deduplicates repeated realtime delivery by persisted notification id', () => {
    const first = row();
    const merged = mergeNotifications([first], [row({ message: 'Updated copy' })]);

    expect(merged).toHaveLength(1);
    expect(merged[0].message).toBe('Updated copy');
  });

  it('rejects payloads without a persisted id or target user', () => {
    expect(normalizeNotification({ title: 'Missing id', userId: 'user-1' })).toBeNull();
    expect(normalizeNotification({ id: 'notification-1', title: 'Missing user' })).toBeNull();
  });
});
