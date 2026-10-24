import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mocks = vi.hoisted(() => {
  const socket = { handlers: new Map() };
  socket.on = vi.fn((event, handler) => socket.handlers.set(event, handler));
  socket.off = vi.fn((event, handler) => {
    if (socket.handlers.get(event) === handler) socket.handlers.delete(event);
  });
  socket.emitConnect = () => socket.handlers.get('connect')?.();
  socket.emitNotification = (payload) => socket.handlers.get('notification_received')?.(payload);

  return {
    user: null,
    socket,
    notificationsAPI: {
      list: vi.fn(),
      unreadCount: vi.fn(),
      markRead: vi.fn(),
      markAllRead: vi.fn(),
    },
  };
});

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ user: mocks.user }),
}));

vi.mock('../../context/SocketContext', () => ({
  useSocket: () => ({ socket: mocks.socket }),
}));

vi.mock('../../services/api', () => ({
  notificationsAPI: mocks.notificationsAPI,
}));

import { NotificationProvider } from '../../context/NotificationContext';
import NotificationBell from '../../components/notifications/NotificationBell';

const notification = (overrides = {}) => ({
  id: 'notification-1',
  user_id: 'buyer-1',
  type: 'GENERAL',
  title: 'Order update',
  message: 'Your order is ready.',
  is_read: false,
  created_at: '2026-08-19T01:00:00.000Z',
  ...overrides,
});

function renderBell() {
  return render(
    <NotificationProvider>
      <NotificationBell />
    </NotificationProvider>
  );
}

describe('frontend notifications', () => {
  beforeEach(() => {
    mocks.user = { id: 'buyer-1', role: 'buyer' };
    mocks.socket.handlers.clear();
    vi.clearAllMocks();
    mocks.notificationsAPI.list.mockResolvedValue({ notifications: [] });
    mocks.notificationsAPI.unreadCount.mockResolvedValue({ count: 0 });
    mocks.notificationsAPI.markRead.mockResolvedValue({ success: true });
    mocks.notificationsAPI.markAllRead.mockResolvedValue({ success: true });
  });

  afterEach(() => {
    mocks.socket.handlers.clear();
  });

  it('retrieves initial notifications and displays the server unread count/content', async () => {
    mocks.notificationsAPI.list.mockResolvedValue({ notifications: [notification()] });
    mocks.notificationsAPI.unreadCount.mockResolvedValue({ count: 1 });

    renderBell();

    await waitFor(() => expect(mocks.notificationsAPI.list).toHaveBeenCalledTimes(1));
    expect(mocks.notificationsAPI.unreadCount).toHaveBeenCalledTimes(1);

    await userEvent.setup().click(screen.getByRole('button', { name: /Notifications, 1 unread/i }));
    expect(screen.getByText('Order update')).toBeInTheDocument();
    expect(screen.getByText('Your order is ready.')).toBeInTheDocument();
  });

  it('updates immediately on notification_received, counts unread items, and ignores duplicate or foreign events', async () => {
    const user = userEvent.setup();
    renderBell();
    await waitFor(() => expect(mocks.notificationsAPI.list).toHaveBeenCalled());

    const realtimeNotification = notification({
      id: 'notification-realtime',
      title: 'Realtime update',
      message: 'Delivered without reload.',
    });
    mocks.socket.emitNotification(realtimeNotification);
    mocks.socket.emitNotification(realtimeNotification);
    mocks.socket.emitNotification({ ...realtimeNotification, id: 'seller-only', user_id: 'seller-1' });

    await waitFor(() => expect(screen.getByRole('button', { name: /Notifications, 1 unread/i })).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /Notifications, 1 unread/i }));
    expect(screen.getAllByText('Realtime update')).toHaveLength(1);
    expect(screen.queryByText('seller-only')).not.toBeInTheDocument();
  });

  it('resynchronizes persisted notifications and exact unread count after reconnect', async () => {
    mocks.notificationsAPI.list
      .mockResolvedValueOnce({ notifications: [notification()] })
      .mockResolvedValueOnce({ notifications: [notification({ is_read: true })] });
    mocks.notificationsAPI.unreadCount
      .mockResolvedValueOnce({ count: 2 })
      .mockResolvedValueOnce({ count: 0 });

    renderBell();
    await waitFor(() => expect(mocks.notificationsAPI.list).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('button', { name: /Notifications, 2 unread/i })).toBeInTheDocument();

    mocks.socket.emitConnect();

    await waitFor(() => {
      expect(mocks.notificationsAPI.list).toHaveBeenCalledTimes(2);
      expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument();
    });
  });

  it('marks one notification read and updates unread state without changing the server contract', async () => {
    const user = userEvent.setup();
    mocks.notificationsAPI.list.mockResolvedValue({ notifications: [notification()] });
    mocks.notificationsAPI.unreadCount.mockResolvedValue({ count: 1 });
    renderBell();

    await waitFor(() => expect(screen.getByRole('button', { name: /Notifications, 1 unread/i })).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /Notifications, 1 unread/i }));
    await user.click(screen.getByRole('button', { name: /Order update.*Your order is ready/i }));

    await waitFor(() => expect(mocks.notificationsAPI.markRead).toHaveBeenCalledWith('notification-1'));
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument();
  });

  it('marks all loaded notifications read', async () => {
    const user = userEvent.setup();
    mocks.notificationsAPI.list.mockResolvedValue({ notifications: [notification()] });
    mocks.notificationsAPI.unreadCount.mockResolvedValue({ count: 1 });
    renderBell();

    await waitFor(() => expect(screen.getByRole('button', { name: /Notifications, 1 unread/i })).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: /Notifications, 1 unread/i }));
    await user.click(screen.getByRole('button', { name: 'Mark all read' }));

    await waitFor(() => expect(mocks.notificationsAPI.markAllRead).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument();
  });

  it('keeps buyer and seller notification state isolated across identity changes', async () => {
    const sellerNotification = notification({
      id: 'seller-notification',
      user_id: 'seller-1',
      title: 'Seller verification',
      message: 'Your seller verification changed.',
    });
    mocks.notificationsAPI.list.mockImplementation(() => Promise.resolve({
      notifications: mocks.user.id === 'seller-1' ? [sellerNotification] : [],
    }));
    mocks.notificationsAPI.unreadCount.mockResolvedValue({ count: 1 });

    const view = renderBell();
    await waitFor(() => expect(mocks.notificationsAPI.list).toHaveBeenCalled());
    const buyerEvent = notification({ id: 'buyer-event', user_id: 'buyer-1' });
    mocks.socket.emitNotification({ ...buyerEvent, user_id: 'seller-1' });
    expect(screen.queryByText('Seller verification')).not.toBeInTheDocument();

    mocks.user = { id: 'seller-1', role: 'seller' };
    view.rerender(
      <NotificationProvider>
        <NotificationBell />
      </NotificationProvider>
    );

    await waitFor(() => expect(screen.getByRole('button', { name: /Notifications, 1 unread/i })).toBeInTheDocument());
    await userEvent.setup().click(screen.getByRole('button', { name: /Notifications, 1 unread/i }));
    expect(screen.getByText('Seller verification')).toBeInTheDocument();
    expect(screen.queryByText('Order update')).not.toBeInTheDocument();
  });

  it('does not retrieve or display notifications when unauthenticated', async () => {
    mocks.user = null;
    renderBell();
    await waitFor(() => expect(mocks.notificationsAPI.list).not.toHaveBeenCalled());

    await userEvent.setup().click(screen.getByRole('button', { name: 'Notifications' }));
    expect(screen.getByText('No notifications yet.')).toBeInTheDocument();
  });

  it('renders pop-number badge with proper count and calls onItemClick callback', async () => {
    const onItemClick = vi.fn();
    const mockTask = notification({
      id: 'task-notif-1',
      type: 'DELIVERY_ASSIGNED',
      title: 'New Delivery Assignment',
      message: 'You have been assigned Order 12345.',
      data: { orderId: '12345', path: '/delivery?view=tasks' },
    });
    mocks.notificationsAPI.list.mockResolvedValue({ notifications: [mockTask] });
    mocks.notificationsAPI.unreadCount.mockResolvedValue({ count: 2 });

    render(
      <NotificationProvider>
        <NotificationBell onItemClick={onItemClick} />
      </NotificationProvider>
    );

    await waitFor(() => expect(screen.getByRole('button', { name: /Notifications, 2 unread/i })).toBeInTheDocument());
    const badge = screen.getByLabelText('2 unread notifications');
    expect(badge).toHaveClass('tn-notification__badge');
    expect(badge).toHaveClass('tn-notification__badge--pop');
    expect(badge).toHaveTextContent('2');

    await userEvent.setup().click(screen.getByRole('button', { name: /Notifications, 2 unread/i }));
    expect(screen.getByText('New Delivery Assignment')).toBeInTheDocument();

    await userEvent.setup().click(screen.getByText('New Delivery Assignment'));
    expect(onItemClick).toHaveBeenCalledWith(expect.objectContaining({
      id: 'task-notif-1',
      type: 'DELIVERY_ASSIGNED',
    }));
  });
});
