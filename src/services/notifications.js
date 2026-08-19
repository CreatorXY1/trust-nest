export function normalizeNotification(raw) {
  if (!raw || raw.id == null) return null;

  const userId = raw.userId ?? raw.user_id;
  if (userId == null) return null;

  return {
    id: String(raw.id),
    userId: String(userId),
    type: raw.type ?? 'GENERAL',
    title: raw.title ?? 'Notification',
    message: raw.message ?? '',
    data: raw.data ?? null,
    isRead: Boolean(raw.isRead ?? raw.is_read),
    readAt: raw.readAt ?? raw.read_at ?? null,
    createdAt: raw.createdAt ?? raw.created_at ?? null,
  };
}

export function mergeNotifications(existing, incoming) {
  const byId = new Map(existing.map((notification) => [notification.id, notification]));

  incoming.forEach((notification) => {
    if (notification) {
      byId.set(notification.id, { ...byId.get(notification.id), ...notification });
    }
  });

  return [...byId.values()].sort((left, right) => {
    const leftTime = left.createdAt ? Date.parse(left.createdAt) : 0;
    const rightTime = right.createdAt ? Date.parse(right.createdAt) : 0;
    return rightTime - leftTime;
  });
}
