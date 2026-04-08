import { useEffect, useMemo, useRef, useState } from 'react';
import { useSocket } from '../../context/SocketContext';
import Button from '../../components/ui/Button';
import Spinner from '../../components/ui/Spinner';
import { resellerAPI } from '../../services/api';
import { socketEvents } from '../../services/socket';
import { dateTime, timeAgo } from '../../utils/formatters';
import {
  encodeMessagePayload,
  formatFileSize,
  getMessagePreview,
  isImageLikeMime,
  parseMessageContent,
} from '../../utils/messages';

const MESSAGE_EDIT_WINDOW_MS = 7 * 60 * 1000;
const CHAT_EMOJIS = ['😀', '😂', '😍', '🥰', '😎', '🤔', '🙏', '👍', '👏', '🔥', '🎉', '❤️', '💯', '😢', '😡', '🤝'];

function normalizeMessage(message) {
  const contentRaw = String(message.content ?? '');
  return {
    id: message.id,
    conversationId: message.conversationId ?? message.conversation_id,
    senderId: message.senderId ?? message.sender_id,
    senderRole: message.senderRole ?? message.sender_role,
    content: contentRaw,
    payload: parseMessageContent(contentRaw),
    preview: getMessagePreview(contentRaw),
    createdAt: message.createdAt ?? message.created_at,
    editedAt: message.editedAt ?? message.edited_at ?? null,
    deletedAt: message.deletedAt ?? message.deleted_at ?? null,
  };
}

function upsertMessage(list, next) {
  const index = list.findIndex((item) => item.id === next.id);
  if (index < 0) return [...list, next];
  const copy = [...list];
  copy[index] = next;
  return copy;
}

function isWithinEditWindow(message, nowMs = Date.now()) {
  const createdAtMs = new Date(message?.createdAt ?? '').getTime();
  if (!Number.isFinite(createdAtMs)) return false;
  return nowMs - createdAtMs <= MESSAGE_EDIT_WINDOW_MS;
}

function canEditMessage(message, role, nowMs = Date.now()) {
  return (
    message?.senderRole === role
    && !message?.deletedAt
    && message?.payload?.type === 'text'
    && isWithinEditWindow(message, nowMs)
  );
}

function canDeleteMessage(message, role, nowMs = Date.now()) {
  return (
    message?.senderRole === role
    && !message?.deletedAt
    && message?.payload?.type !== 'deleted'
    && isWithinEditWindow(message, nowMs)
  );
}

function AvatarInitials({ name, size = 32, color = '#a78bfa', bg = 'rgba(124,58,237,0.2)', border = 'rgba(124,58,237,0.3)' }) {
  const initials = (name ?? '')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');
  return (
    <div style={{
      width: size, height: size, borderRadius: size / 3,
      background: bg, border: `1px solid ${border}`,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontSize: size * 0.35, fontWeight: 700, color, flexShrink: 0,
      letterSpacing: '0.03em',
    }}>
      {initials || '?'}
    </div>
  );
}

function MessagePayloadBody({ payload }) {
  if (!payload || payload.type === 'text') {
    return <p style={{ fontSize: 13.5, lineHeight: 1.55, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{payload?.text ?? ''}</p>;
  }

  if (payload.type === 'deleted') {
    return <p style={{ fontSize: 13.5, lineHeight: 1.55, fontStyle: 'italic', color: 'var(--sv-muted)' }}>Message deleted</p>;
  }

  if (payload.type === 'image') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {payload.text ? (
          <p style={{ fontSize: 13.5, lineHeight: 1.55, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
            {payload.text}
          </p>
        ) : null}
        {payload.fileUrl ? (
          <a href={payload.fileUrl} target="_blank" rel="noreferrer">
            <img
              src={payload.fileUrl}
              alt={payload.fileName || 'Photo'}
              style={{ maxHeight: 220, borderRadius: 10, border: '1px solid rgba(100,72,200,0.25)', objectFit: 'cover' }}
              loading="lazy"
            />
          </a>
        ) : null}
        <p style={{ fontSize: 11, color: 'var(--sv-dim)' }}>
          {payload.fileName || 'Photo'} {payload.size ? `• ${formatFileSize(payload.size)}` : ''}
        </p>
      </div>
    );
  }

  if (payload.type === 'file') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        {payload.text ? (
          <p style={{ fontSize: 13.5, lineHeight: 1.55, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
            {payload.text}
          </p>
        ) : null}
        <a
          href={payload.fileUrl}
          target="_blank"
          rel="noreferrer"
          style={{ fontSize: 13.5, color: '#f5d76e', textDecoration: 'underline', wordBreak: 'break-all' }}
        >
          {payload.fileName || 'Open attachment'}
        </a>
        <p style={{ fontSize: 11, color: 'var(--sv-dim)' }}>
          {payload.mimeType || 'File'} {payload.size ? `• ${formatFileSize(payload.size)}` : ''}
        </p>
      </div>
    );
  }

  if (payload.type === 'location') {
    const mapLink = payload.mapUrl || (
      Number.isFinite(Number(payload.latitude)) && Number.isFinite(Number(payload.longitude))
        ? `https://maps.google.com/?q=${payload.latitude},${payload.longitude}`
        : ''
    );
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <p style={{ fontSize: 13.5, lineHeight: 1.55 }}>{payload.label || 'Shared location'}</p>
        {mapLink ? (
          <a href={mapLink} target="_blank" rel="noreferrer" style={{ fontSize: 13.5, color: '#f5d76e', textDecoration: 'underline' }}>
            Open in map
          </a>
        ) : null}
      </div>
    );
  }

  return <p style={{ fontSize: 13.5, lineHeight: 1.55, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{payload.text ?? ''}</p>;
}

export default function ResellerMessagesPage() {
  const { socket, connected } = useSocket() ?? {};
  const [conversations, setConversations] = useState([]);
  const [activeConversationId, setActiveConversationId] = useState('');
  const [messages, setMessages] = useState([]);
  const [loadingConversations, setLoadingConversations] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [conversationError, setConversationError] = useState('');
  const [messageError, setMessageError] = useState('');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [isBuyerTyping, setIsBuyerTyping] = useState(false);
  const [locationLoading, setLocationLoading] = useState(false);
  const [editingMessageId, setEditingMessageId] = useState('');
  const [editDraft, setEditDraft] = useState('');
  const [updatingMessageId, setUpdatingMessageId] = useState('');
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const typingTimeoutRef = useRef(null);
  const messagesEndRef = useRef(null);
  const imageInputRef = useRef(null);
  const fileInputRef = useRef(null);
  const draftInputRef = useRef(null);
  const emojiPanelRef = useRef(null);

  useEffect(() => {
    let ignore = false;
    async function bootstrap() {
      try {
        setLoadingConversations(true); setConversationError('');
        const data = await resellerAPI.listConversations();
        if (ignore) return;
        const list = data.conversations ?? [];
        setConversations(list);
        if (list.length > 0) setActiveConversationId((prev) => prev || list[0].id);
      } catch (err) {
        if (!ignore) setConversationError(err.message ?? 'Failed to load conversations.');
      } finally {
        if (!ignore) setLoadingConversations(false);
      }
    }
    bootstrap();
    return () => { ignore = true; };
  }, []);

  useEffect(() => {
    if (!activeConversationId) { setMessages([]); return; }
    let ignore = false;
    async function loadMessages() {
      try {
        setLoadingMessages(true); setMessageError('');
        const data = await resellerAPI.getConversationMessages(activeConversationId);
        if (ignore) return;
        setMessages((data.messages ?? []).map(normalizeMessage));
        setConversations((prev) =>
          prev.map((c) => c.id === activeConversationId ? { ...c, unread: 0 } : c)
        );
      } catch (err) {
        if (!ignore) setMessageError(err.message ?? 'Failed to load messages.');
      } finally {
        if (!ignore) setLoadingMessages(false);
      }
    }
    loadMessages();
    return () => { ignore = true; };
  }, [activeConversationId]);

  useEffect(() => {
    if (!socket || !activeConversationId) return undefined;
    socketEvents.joinConversation(activeConversationId);

    const onMessage = (payload) => {
      const next = normalizeMessage(payload);
      const convId = next.conversationId;
      if (!convId) return;
      setConversations((prev) =>
        prev.map((c) => c.id === convId
          ? { ...c, last_message: next.content, last_at: next.createdAt, unread: convId === activeConversationId ? 0 : Number(c.unread ?? 0) + 1 }
          : c
        )
      );
      if (convId !== activeConversationId) return;
      setMessages((prev) => upsertMessage(prev, next));
      setIsBuyerTyping(false);
    };

    const onMessageUpdated = (payload) => {
      const next = normalizeMessage(payload);
      const convId = next.conversationId;
      if (!convId) return;

      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== convId) return c;
          const lastAtMs = new Date(c.last_at ?? '').getTime();
          const messageAtMs = new Date(next.createdAt ?? '').getTime();
          const shouldUpdatePreview =
            !Number.isFinite(lastAtMs)
            || !Number.isFinite(messageAtMs)
            || messageAtMs >= lastAtMs;
          if (!shouldUpdatePreview) return c;
          return {
            ...c,
            last_message: next.content,
            last_at: next.createdAt ?? c.last_at,
          };
        })
      );

      if (convId !== activeConversationId) return;
      setMessages((prev) => upsertMessage(prev, next));
      if (editingMessageId && next.id === editingMessageId) {
        setEditingMessageId('');
        setEditDraft('');
      }
    };

    const onTyping = (payload) => {
      if (payload?.conversationId !== activeConversationId) return;
      setIsBuyerTyping(Boolean(payload?.isTyping));
    };

    socket.on('message:received', onMessage);
    socket.on('message:updated', onMessageUpdated);
    socket.on('typing', onTyping);

    return () => {
      socket.off('message:received', onMessage);
      socket.off('message:updated', onMessageUpdated);
      socket.off('typing', onTyping);
      socketEvents.leaveConversation(activeConversationId);
      setIsBuyerTyping(false);
    };
  }, [socket, activeConversationId, editingMessageId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages, activeConversationId]);

  useEffect(() => () => { if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current); }, []);

  useEffect(() => {
    const interval = window.setInterval(() => setNowMs(Date.now()), 15000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    setEditingMessageId('');
    setEditDraft('');
    setEmojiOpen(false);
  }, [activeConversationId]);

  useEffect(() => {
    if (!emojiOpen) return undefined;
    const onDocumentClick = (event) => {
      if (emojiPanelRef.current?.contains(event.target)) return;
      setEmojiOpen(false);
    };
    document.addEventListener('mousedown', onDocumentClick);
    return () => document.removeEventListener('mousedown', onDocumentClick);
  }, [emojiOpen]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) ?? null,
    [conversations, activeConversationId]
  );

  function syncConversationPreviewWithMessage(next) {
    setConversations((prev) =>
      prev.map((c) => {
        if (c.id !== next.conversationId) return c;
        const lastAtMs = new Date(c.last_at ?? '').getTime();
        const messageAtMs = new Date(next.createdAt ?? '').getTime();
        const shouldUpdatePreview =
          !Number.isFinite(lastAtMs)
          || !Number.isFinite(messageAtMs)
          || messageAtMs >= lastAtMs;
        if (!shouldUpdatePreview) return c;
        return {
          ...c,
          last_message: next.content,
          last_at: next.createdAt ?? c.last_at,
        };
      })
    );
  }

  function appendEmoji(emoji) {
    setEmojiOpen(false);
    const input = draftInputRef.current;
    if (!input) {
      setDraft((prev) => `${prev}${emoji}`);
      return;
    }

    const start = input.selectionStart ?? draft.length;
    const end = input.selectionEnd ?? draft.length;
    const nextDraft = `${draft.slice(0, start)}${emoji}${draft.slice(end)}`;
    setDraft(nextDraft);

    window.requestAnimationFrame(() => {
      input.focus();
      const cursor = start + emoji.length;
      input.setSelectionRange(cursor, cursor);
    });
  }

  function startEditMessage(message) {
    if (!canEditMessage(message, 'reseller', nowMs)) return;
    setEditingMessageId(message.id);
    setEditDraft(message.payload?.text ?? '');
    setMessageError('');
  }

  function cancelEditMessage() {
    setEditingMessageId('');
    setEditDraft('');
  }

  function handleDraftChange(event) {
    const value = event.target.value;
    setDraft(value);
    if (!activeConversationId) return;
    socketEvents.typing(activeConversationId, Boolean(value.trim()));
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = window.setTimeout(() => {
      socketEvents.typing(activeConversationId, false);
    }, 1200);
  }

  async function handleSend(event) {
    event.preventDefault();
    if (!activeConversationId || !draft.trim()) return;
    const content = draft.trim();
    setDraft('');
    try {
      setSending(true); setMessageError('');
      const data = await resellerAPI.sendConversationMessage(activeConversationId, content);
      const sent = normalizeMessage({ ...data.message, senderRole: 'reseller', conversationId: activeConversationId });
      setMessages((prev) => upsertMessage(prev, sent));
      setConversations((prev) =>
        prev.map((c) => c.id === activeConversationId ? { ...c, last_message: sent.content, last_at: sent.createdAt } : c)
      );
      socketEvents.typing(activeConversationId, false);
      setEmojiOpen(false);
    } catch (err) {
      setDraft(content);
      setMessageError(err.message ?? 'Failed to send message.');
    } finally {
      setSending(false);
    }
  }

  async function handleSaveEditedMessage() {
    if (!editingMessageId) return;
    const nextContent = editDraft.trim();
    if (!nextContent) {
      setMessageError('Edited message cannot be empty.');
      return;
    }

    try {
      setUpdatingMessageId(editingMessageId);
      setMessageError('');
      const data = await resellerAPI.updateConversationMessage(editingMessageId, nextContent);
      const updated = normalizeMessage(data.message);
      setMessages((prev) => upsertMessage(prev, updated));
      syncConversationPreviewWithMessage(updated);
      setEditingMessageId('');
      setEditDraft('');
    } catch (err) {
      setMessageError(err.message ?? 'Failed to edit message.');
    } finally {
      setUpdatingMessageId('');
    }
  }

  async function handleDeleteMessage(message) {
    if (!message?.id) return;
    const ok = window.confirm('Delete this message? You can only do this within 7 minutes of sending.');
    if (!ok) return;

    try {
      setUpdatingMessageId(message.id);
      setMessageError('');
      const data = await resellerAPI.deleteConversationMessage(message.id);
      const updated = normalizeMessage(data.message);
      setMessages((prev) => upsertMessage(prev, updated));
      syncConversationPreviewWithMessage(updated);
      if (editingMessageId === message.id) {
        setEditingMessageId('');
        setEditDraft('');
      }
    } catch (err) {
      setMessageError(err.message ?? 'Failed to delete message.');
    } finally {
      setUpdatingMessageId('');
    }
  }

  async function sendRichPayload(payload) {
    const content = encodeMessagePayload(payload);
    const data = await resellerAPI.sendConversationMessage(activeConversationId, content);
    const sent = normalizeMessage({ ...data.message, senderRole: 'reseller', conversationId: activeConversationId });
    setMessages((prev) => upsertMessage(prev, sent));
    setConversations((prev) =>
      prev.map((c) => c.id === activeConversationId ? { ...c, last_message: sent.content, last_at: sent.createdAt } : c)
    );
    socketEvents.typing(activeConversationId, false);
    setEmojiOpen(false);
  }

  async function handleAttachmentSelected(event, mode = 'file') {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !activeConversationId) return;

    try {
      setSending(true);
      setMessageError('');
      const upload = await resellerAPI.uploadConversationAttachment(activeConversationId, file);
      const typeFromMime = isImageLikeMime(upload?.mimeType ?? file.type) ? 'image' : 'file';
      await sendRichPayload({
        type: mode === 'image' ? 'image' : typeFromMime,
        fileUrl: upload?.url,
        fileName: upload?.fileName || file.name,
        mimeType: upload?.mimeType || file.type || 'application/octet-stream',
        size: upload?.size ?? file.size ?? 0,
      });
    } catch (err) {
      setMessageError(err.message ?? 'Failed to upload attachment.');
    } finally {
      setSending(false);
    }
  }

  async function handleShareLocation() {
    if (!activeConversationId || !navigator.geolocation) {
      setMessageError('Geolocation is not available on this device/browser.');
      return;
    }

    try {
      setLocationLoading(true);
      setSending(true);
      setMessageError('');
      const position = await new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 12000,
        });
      });
      const latitude = Number(position.coords.latitude);
      const longitude = Number(position.coords.longitude);
      const mapUrl = `https://maps.google.com/?q=${latitude},${longitude}`;
      await sendRichPayload({
        type: 'location',
        latitude,
        longitude,
        mapUrl,
        label: 'Shared live location',
      });
    } catch (err) {
      setMessageError(err?.message || 'Unable to share location.');
    } finally {
      setLocationLoading(false);
      setSending(false);
    }
  }

  const panelStyle = {
    borderRadius: 18,
    background: 'rgba(14,9,28,0.7)',
    border: '1px solid var(--sv-border)',
    overflow: 'hidden',
  };

  return (
    <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', minHeight: '72vh', paddingBottom: 24 }}>

      {/* ── Sidebar: conversation list ── */}
      <aside style={panelStyle}>
        {/* Sidebar header */}
        <div style={{
          padding: '14px 18px',
          borderBottom: '1px solid rgba(100,72,200,0.14)',
          background: 'rgba(20,14,40,0.5)',
        }}>
          <h1 style={{ fontFamily: 'Syne, sans-serif', fontSize: 16, fontWeight: 700, color: '#f0ecff', marginBottom: 4 }}>
            Conversations
          </h1>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{
              width: 7, height: 7, borderRadius: '50%', flexShrink: 0,
              background: connected ? '#22c55e' : '#4e4070',
              boxShadow: connected ? '0 0 6px rgba(34,197,94,0.6)' : 'none',
            }} />
            <span style={{ fontSize: 11.5, color: 'var(--sv-dim)' }}>
              {connected ? 'Live updates connected' : 'Offline mode'}
            </span>
          </div>
        </div>

        {loadingConversations ? (
          <div style={{ padding: 24, display: 'flex', justifyContent: 'center' }}>
            <Spinner />
          </div>
        ) : conversationError ? (
          <div style={{ margin: 12, padding: '12px 14px', borderRadius: 10, background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.22)', fontSize: 13, color: '#f87171' }}>
            {conversationError}
          </div>
        ) : conversations.length === 0 ? (
          <div style={{ padding: 18, fontSize: 13.5, color: 'var(--sv-muted)', textAlign: 'center', paddingTop: 32 }}>
            No buyer messages yet.
          </div>
        ) : (
          <div style={{ maxHeight: '65vh', overflowY: 'auto' }}>
            {conversations.map((conv) => {
              const isActive = conv.id === activeConversationId;
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => setActiveConversationId(conv.id)}
                  className={`seller-conv-item${isActive ? ' active' : ''}`}
                  style={{
                    width: '100%', textAlign: 'left',
                    padding: '13px 18px',
                    borderBottom: '1px solid rgba(100,72,200,0.08)',
                    display: 'flex', gap: 10, alignItems: 'flex-start',
                    background: isActive ? 'rgba(124,58,237,0.12)' : 'transparent',
                    borderLeft: isActive ? '2px solid rgba(139,92,246,0.7)' : '2px solid transparent',
                    cursor: 'pointer', transition: 'all 0.15s',
                  }}
                >
                  <AvatarInitials name={conv.buyer_name} size={34} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4, marginBottom: 3 }}>
                      <p style={{ fontSize: 13.5, fontWeight: 600, color: isActive ? '#f0ecff' : '#c4b5fd', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {conv.buyer_name}
                      </p>
                      {conv.unread ? (
                        <span style={{
                          fontSize: 10.5, fontWeight: 700, color: '#c4b5fd',
                          background: 'rgba(124,58,237,0.25)', border: '1px solid rgba(139,92,246,0.4)',
                          borderRadius: 100, padding: '1px 7px', flexShrink: 0,
                        }}>
                          {conv.unread}
                        </span>
                      ) : null}
                    </div>
                    <p style={{ fontSize: 11.5, color: 'var(--sv-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginBottom: 2 }}>
                      {conv.product_name}
                    </p>
                    <p style={{ fontSize: 11.5, color: 'var(--sv-dim)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {getMessagePreview(conv.last_message)}
                    </p>
                    <p style={{ fontSize: 11, color: 'var(--sv-dim)', marginTop: 3 }}>
                      {conv.last_at ? timeAgo(conv.last_at) : 'Just created'}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </aside>

      {/* ── Main: chat panel ── */}
      <section style={{ ...panelStyle, display: 'flex', flexDirection: 'column' }}>
        {!activeConversation ? (
          <div style={{
            flex: 1, display: 'flex', flexDirection: 'column',
            alignItems: 'center', justifyContent: 'center',
            padding: 32, textAlign: 'center',
          }}>
            <div style={{
              width: 56, height: 56, borderRadius: 18, marginBottom: 16,
              background: 'rgba(124,58,237,0.1)', border: '1px solid rgba(124,58,237,0.2)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              <svg width="24" height="24" fill="none" stroke="#a78bfa" strokeWidth="1.6" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
              </svg>
            </div>
            <p style={{ fontSize: 15, color: 'var(--sv-muted)', fontWeight: 500, marginBottom: 6 }}>No conversation selected</p>
            <p style={{ fontSize: 13, color: 'var(--sv-dim)' }}>Pick a buyer conversation to start replying.</p>
          </div>
        ) : (
          <>
            {/* Chat header */}
            <header style={{
              padding: '14px 20px',
              borderBottom: '1px solid rgba(100,72,200,0.14)',
              background: 'rgba(20,14,40,0.5)',
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <AvatarInitials name={activeConversation.buyer_name} size={36} />
                <div>
                  <p style={{ fontSize: 14.5, fontWeight: 600, color: '#f0ecff', marginBottom: 2 }}>
                    {activeConversation.buyer_name}
                  </p>
                  <p style={{ fontSize: 12, color: 'var(--sv-dim)' }}>{activeConversation.product_name}</p>
                </div>
              </div>
              <span style={{
                fontSize: 12, padding: '4px 11px', borderRadius: 100,
                background: 'rgba(139,92,246,0.12)', border: '1px solid rgba(139,92,246,0.28)',
                color: '#c4b5fd', fontWeight: 500, maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis',
              }}>
                {activeConversation.buyer_email || 'Buyer'}
              </span>
            </header>

            {/* Messages */}
            <div style={{ flex: 1, minHeight: 280, maxHeight: '52vh', overflowY: 'auto', padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 12 }}>
              {loadingMessages ? (
                <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Spinner />
                </div>
              ) : (
                <>
                  {messages.map((message) => {
                    const mine = message.senderRole === 'reseller';
                    const isEditing = editingMessageId === message.id;
                    const canEdit = canEditMessage(message, 'reseller', nowMs);
                    const canDelete = canDeleteMessage(message, 'reseller', nowMs);
                    return (
                      <div key={message.id} style={{ display: 'flex', justifyContent: mine ? 'flex-end' : 'flex-start', gap: 8, alignItems: 'flex-end' }}>
                        {!mine && (
                          <AvatarInitials name={activeConversation.buyer_name} size={28}
                            color="#c4b5fd" bg="rgba(124,58,237,0.15)" border="rgba(124,58,237,0.25)" />
                        )}
                        <div className={mine ? 'chat-bubble-buyer' : 'chat-bubble-seller'}>
                          {isEditing ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                              <textarea
                                value={editDraft}
                                onChange={(event) => setEditDraft(event.target.value)}
                                rows={3}
                                className="form-input"
                                style={{ resize: 'vertical', minHeight: 72 }}
                                placeholder="Edit your message..."
                              />
                              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                                <button
                                  type="button"
                                  onClick={cancelEditMessage}
                                  disabled={updatingMessageId === message.id}
                                  style={{
                                    padding: '6px 10px',
                                    borderRadius: 8,
                                    border: '1px solid rgba(100,72,200,0.35)',
                                    background: 'rgba(20,14,40,0.6)',
                                    color: 'var(--sv-dim)',
                                    fontSize: 12,
                                    cursor: updatingMessageId === message.id ? 'not-allowed' : 'pointer',
                                    opacity: updatingMessageId === message.id ? 0.6 : 1,
                                  }}
                                >
                                  Cancel
                                </button>
                                <Button
                                  type="button"
                                  size="sm"
                                  className="seller-btn-primary"
                                  loading={updatingMessageId === message.id}
                                  onClick={handleSaveEditedMessage}
                                  disabled={!editDraft.trim()}
                                >
                                  Save
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <MessagePayloadBody payload={message.payload} />
                          )}
                          <p style={{ fontSize: 11, color: 'var(--sv-dim)', marginTop: 5 }}>
                            {dateTime(message.createdAt)}
                            {message.deletedAt ? ' · deleted' : ''}
                            {!message.deletedAt && message.editedAt ? ' · edited' : ''}
                            {mine && !canEdit && !canDelete ? ' · locked' : ''}
                          </p>
                          {!isEditing && mine && (canEdit || canDelete) ? (
                            <div style={{ marginTop: 6, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                              {canEdit ? (
                                <button
                                  type="button"
                                  onClick={() => startEditMessage(message)}
                                  style={{
                                    fontSize: 11,
                                    color: 'var(--sv-dim)',
                                    textDecoration: 'underline',
                                    textUnderlineOffset: 2,
                                    background: 'transparent',
                                    border: 'none',
                                    cursor: 'pointer',
                                  }}
                                >
                                  Edit
                                </button>
                              ) : null}
                              {canDelete ? (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteMessage(message)}
                                  disabled={updatingMessageId === message.id}
                                  style={{
                                    fontSize: 11,
                                    color: '#fca5a5',
                                    textDecoration: 'underline',
                                    textUnderlineOffset: 2,
                                    background: 'transparent',
                                    border: 'none',
                                    cursor: updatingMessageId === message.id ? 'not-allowed' : 'pointer',
                                    opacity: updatingMessageId === message.id ? 0.7 : 1,
                                  }}
                                >
                                  {updatingMessageId === message.id ? 'Deleting...' : 'Delete'}
                                </button>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                        {mine && (
                          <AvatarInitials name="Me" size={28}
                            color="#a78bfa" bg="rgba(109,40,217,0.2)" border="rgba(124,58,237,0.3)" />
                        )}
                      </div>
                    );
                  })}
                  {isBuyerTyping && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <AvatarInitials name={activeConversation.buyer_name} size={26}
                        color="#c4b5fd" bg="rgba(124,58,237,0.12)" border="rgba(124,58,237,0.2)" />
                      <div style={{
                        padding: '9px 14px', borderRadius: '14px 14px 14px 4px',
                        background: 'rgba(22,15,46,0.7)', border: '1px solid var(--sv-border)',
                        display: 'flex', gap: 4, alignItems: 'center',
                      }}>
                        {[0, 1, 2].map((i) => (
                          <span key={i} style={{
                            width: 6, height: 6, borderRadius: '50%',
                            background: '#a78bfa', opacity: 0.6,
                            animation: `pulse-violet 1.4s ease infinite`,
                            animationDelay: `${i * 0.2}s`,
                          }} />
                        ))}
                      </div>
                    </div>
                  )}
                  <div ref={messagesEndRef} />
                </>
              )}
            </div>

            {/* Send error */}
            {messageError && (
              <div style={{ padding: '10px 18px', fontSize: 13, color: '#f87171', borderTop: '1px solid rgba(239,68,68,0.15)', background: 'rgba(239,68,68,0.06)' }}>
                {messageError}
              </div>
            )}

            {/* Input */}
            <form onSubmit={handleSend} style={{
              padding: '14px 18px',
              borderTop: '1px solid rgba(100,72,200,0.14)',
              background: 'rgba(10,6,22,0.5)',
              display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap',
            }}>
              <p style={{ width: '100%', fontSize: 11, color: 'var(--sv-dim)' }}>
                You can edit or delete your own sent messages within 7 minutes.
              </p>
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={(event) => handleAttachmentSelected(event, 'image')}
              />
              <input
                ref={fileInputRef}
                type="file"
                style={{ display: 'none' }}
                onChange={(event) => handleAttachmentSelected(event, 'file')}
              />
              <button
                type="button"
                onClick={() => imageInputRef.current?.click()}
                disabled={!activeConversationId || sending}
                style={{
                  padding: '9px 10px',
                  borderRadius: 10,
                  border: '1px solid rgba(100,72,200,0.35)',
                  background: 'rgba(20,14,40,0.75)',
                  color: 'var(--sv-muted)',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: sending ? 'not-allowed' : 'pointer',
                  opacity: sending ? 0.6 : 1,
                }}
                title="Add photo"
              >
                Photo
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={!activeConversationId || sending}
                style={{
                  padding: '9px 10px',
                  borderRadius: 10,
                  border: '1px solid rgba(100,72,200,0.35)',
                  background: 'rgba(20,14,40,0.75)',
                  color: 'var(--sv-muted)',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: sending ? 'not-allowed' : 'pointer',
                  opacity: sending ? 0.6 : 1,
                }}
                title="Add file"
              >
                File
              </button>
              <button
                type="button"
                onClick={handleShareLocation}
                disabled={!activeConversationId || sending || locationLoading}
                style={{
                  padding: '9px 10px',
                  borderRadius: 10,
                  border: '1px solid rgba(100,72,200,0.35)',
                  background: 'rgba(20,14,40,0.75)',
                  color: 'var(--sv-muted)',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: sending ? 'not-allowed' : 'pointer',
                  opacity: sending ? 0.6 : 1,
                }}
                title="Share location"
              >
                {locationLoading ? 'Locating…' : 'Location'}
              </button>
              <div ref={emojiPanelRef} style={{ position: 'relative' }}>
                <button
                  type="button"
                  onClick={() => setEmojiOpen((prev) => !prev)}
                  disabled={!activeConversationId || sending}
                  style={{
                    padding: '9px 10px',
                    borderRadius: 10,
                    border: '1px solid rgba(100,72,200,0.35)',
                    background: 'rgba(20,14,40,0.75)',
                    color: 'var(--sv-muted)',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: sending ? 'not-allowed' : 'pointer',
                    opacity: sending ? 0.6 : 1,
                  }}
                  title="Add emoji"
                >
                  Emoji
                </button>
                {emojiOpen ? (
                  <div style={{
                    position: 'absolute',
                    bottom: 44,
                    left: 0,
                    zIndex: 20,
                    width: 220,
                    padding: 8,
                    borderRadius: 12,
                    border: '1px solid rgba(100,72,200,0.4)',
                    background: 'rgba(8,5,20,0.96)',
                    boxShadow: '0 12px 30px rgba(4,2,10,0.45)',
                  }}>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, minmax(0, 1fr))', gap: 4 }}>
                      {CHAT_EMOJIS.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => appendEmoji(emoji)}
                          style={{
                            height: 28,
                            width: 24,
                            borderRadius: 6,
                            border: 'none',
                            background: 'transparent',
                            cursor: 'pointer',
                            fontSize: 17,
                          }}
                          title={`Insert ${emoji}`}
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
              <input
                ref={draftInputRef}
                type="text"
                value={draft}
                onChange={handleDraftChange}
                placeholder="Type your reply…"
                className="form-input"
                style={{ flex: '1 1 220px', minWidth: 0 }}
              />
              <Button type="submit" className="seller-btn-primary w-full sm:w-auto" loading={sending} disabled={!draft.trim()}>
                Send
              </Button>
            </form>
          </>
        )}
      </section>
    </div>
  );
}

