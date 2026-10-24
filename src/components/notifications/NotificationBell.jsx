import { useEffect, useRef, useState } from 'react';
import { useNotifications } from '../../context/NotificationContext';
import './NotificationBell.css';

function BellIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path strokeLinecap="round" strokeLinejoin="round" d="M15 17H9m9-2V10a6 6 0 0 0-12 0v5l-2 2h16l-2-2Zm-5 5h-2" />
    </svg>
  );
}

function formatNotificationDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString([], { dateStyle: 'short', timeStyle: 'short' });
}

export default function NotificationBell({ buttonClassName = '', iconClassName = '', onItemClick }) {
  const { notifications, unreadCount, loading, error, markRead, markAllRead } = useNotifications();
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const handleOutsideClick = (event) => {
      if (!containerRef.current?.contains(event.target)) setOpen(false);
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <div className="tn-notification" ref={containerRef}>
      <button
        type="button"
        className={`tn-notification__trigger ${buttonClassName}`.trim()}
        onClick={() => setOpen((current) => !current)}
        aria-label={unreadCount ? `Notifications, ${unreadCount} unread` : 'Notifications'}
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        {iconClassName ? <i aria-hidden="true" className={iconClassName} /> : <BellIcon />}
        {unreadCount > 0 && (
          <span
            key={unreadCount}
            className="tn-notification__badge tn-notification__badge--pop"
            aria-label={`${unreadCount} unread notifications`}
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <section className="tn-notification__panel" role="dialog" aria-label="Notifications">
          <div className="tn-notification__header">
            <h2>Notifications</h2>
            <button type="button" onClick={() => void markAllRead()} disabled={!unreadCount}>
              Mark all read
            </button>
          </div>

          {loading && <p className="tn-notification__status">Loading notifications...</p>}
          {error && <p className="tn-notification__status">Unable to load notifications.</p>}
          {!loading && !error && !notifications.length && (
            <p className="tn-notification__status">No notifications yet.</p>
          )}
          {!loading && !error && notifications.length > 0 && (
            <ul className="tn-notification__list">
              {notifications.map((notification) => (
                <li key={notification.id}>
                  <button
                    type="button"
                    className={`tn-notification__item${notification.isRead ? '' : ' tn-notification__item--unread'}`}
                    onClick={() => {
                      void markRead(notification.id);
                      onItemClick?.(notification);
                      setOpen(false);
                    }}
                  >
                    <span className="tn-notification__item-title">{notification.title}</span>
                    <span className="tn-notification__item-message">{notification.message}</span>
                    {notification.type === 'ORDER_CREATED' && Array.isArray(notification.data?.items) && (
                      <span className="tn-notification__item-details">
                        {notification.data.items.map((item) => `${item.quantity} × ${item.name}`).join(' · ')}
                        {Number(notification.data.itemCount) > notification.data.items.length
                          ? ` · +${Number(notification.data.itemCount) - notification.data.items.length} more`
                          : ''}
                      </span>
                    )}
                    <span className="tn-notification__item-date">{formatNotificationDate(notification.createdAt)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
