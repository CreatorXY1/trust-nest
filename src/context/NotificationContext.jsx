import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { notificationsAPI } from '../services/api';
import { mergeNotifications, normalizeNotification } from '../services/notifications';
import { useAuth } from './AuthContext';
import { useSocket } from './SocketContext';

const NotificationContext = createContext(null);
const EMPTY_STATE = { userId: null, notifications: [], unreadCount: 0 };

function stateForUser(state, userId) {
  return state.userId === userId ? state : { ...EMPTY_STATE, userId };
}

export function NotificationProvider({ children }) {
  const { user } = useAuth();
  const { socket } = useSocket() ?? {};
  const userId = user?.id == null ? null : String(user.id);
  const [state, setState] = useState(EMPTY_STATE);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;

    if (!userId) {
      setState(EMPTY_STATE);
      setLoading(false);
      setError(null);
      return undefined;
    }

    const loadNotifications = async () => {
      setLoading(true);
      setError(null);
      try {
        const [listPayload, countPayload] = await Promise.all([
          notificationsAPI.list(),
          notificationsAPI.unreadCount(),
        ]);
        if (cancelled) return;

        const notifications = (listPayload?.notifications ?? [])
          .map(normalizeNotification)
          .filter(Boolean);
        const serverUnreadCount = Number(countPayload?.count ?? 0);

        setState((previous) => {
          const previousForUser = previous.userId === userId ? previous : EMPTY_STATE;
          return {
            userId,
            notifications: mergeNotifications(previousForUser.notifications, notifications),
            // The persisted count is authoritative during recovery. Keeping
            // the previous value here would preserve stale over-counts.
            unreadCount: serverUnreadCount,
          };
        });
      } catch (requestError) {
        if (!cancelled) setError(requestError);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadNotifications();

    if (!socket) {
      return () => {
        cancelled = true;
      };
    }

    const onConnect = () => {
      // A reconnect creates a new server-side socket. Re-read durable state
      // instead of treating the socket event stream as an offline queue.
      void loadNotifications();
    };

    const onNotificationReceived = (payload) => {
      const notification = normalizeNotification(payload);

      // The Socket.IO room is server-controlled, but retain this check as a
      // client-side defense against malformed or misrouted event payloads.
      if (!notification || notification.userId !== userId) return;

      setState((previous) => {
        const previousForUser = stateForUser(previous, userId);
        const existing = previousForUser.notifications.find(({ id }) => id === notification.id);
        let unreadCount = previousForUser.unreadCount;

        if (!existing && !notification.isRead) unreadCount += 1;
        if (existing?.isRead && !notification.isRead) unreadCount += 1;
        if (existing && !existing.isRead && notification.isRead) unreadCount = Math.max(0, unreadCount - 1);

        return {
          userId,
          notifications: mergeNotifications(previousForUser.notifications, [notification]),
          unreadCount,
        };
      });
    };

    socket.on('connect', onConnect);
    socket.on('notification_received', onNotificationReceived);
    return () => {
      cancelled = true;
      socket.off('connect', onConnect);
      socket.off('notification_received', onNotificationReceived);
    };
  }, [socket, userId]);

  const markRead = useCallback(async (notificationId) => {
    const id = String(notificationId);
    const currentState = stateForUser(state, userId);
    const notification = currentState.notifications.find((item) => item.id === id);
    if (!notification || notification.isRead) return;

    setState((previous) => {
      const previousForUser = stateForUser(previous, userId);
      if (!previousForUser.notifications.some((item) => item.id === id && !item.isRead)) {
        return previousForUser;
      }
      return {
        ...previousForUser,
        notifications: previousForUser.notifications.map((item) =>
          item.id === id ? { ...item, isRead: true, readAt: new Date().toISOString() } : item
        ),
        unreadCount: Math.max(0, previousForUser.unreadCount - 1),
      };
    });

    await notificationsAPI.markRead(id);
  }, [state, userId]);

  const markAllRead = useCallback(async () => {
    setState((previous) => {
      const previousForUser = stateForUser(previous, userId);
      return {
        ...previousForUser,
        notifications: previousForUser.notifications.map((notification) => ({
          ...notification,
          isRead: true,
          readAt: notification.readAt ?? new Date().toISOString(),
        })),
        unreadCount: 0,
      };
    });
    await notificationsAPI.markAllRead();
  }, [userId]);

  const visibleState = stateForUser(state, userId);

  return (
    <NotificationContext.Provider
      value={{
        ...visibleState,
        loading,
        error,
        markRead,
        markAllRead,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const context = useContext(NotificationContext);
  if (!context) throw new Error('useNotifications must be used inside NotificationProvider');
  return context;
}
