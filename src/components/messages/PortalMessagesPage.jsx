import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useSocket } from '../../context/SocketContext';
import { CHAT_EMOJIS, CHAT_EMOJI_COUNT } from '../../constants/chatEmojis';
import Avatar from '../ui/Avatar';
import Button from '../ui/Button';
import Spinner from '../ui/Spinner';
import Badge from '../ui/Badge';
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
const DESKTOP_BREAKPOINT = 1024;

function normalizeMessage(message) {
  const contentRaw = String(message?.content ?? '');
  return {
    id: message?.id,
    conversationId: message?.conversationId ?? message?.conversation_id,
    senderRole: message?.senderRole ?? message?.sender_role,
    senderAvatarUrl: message?.senderAvatarUrl ?? message?.sender_avatar_url ?? null,
    senderName: message?.senderName ?? message?.sender_name ?? null,
    content: contentRaw,
    payload: parseMessageContent(contentRaw),
    createdAt: message?.createdAt ?? message?.created_at,
    editedAt: message?.editedAt ?? message?.edited_at ?? null,
    deletedAt: message?.deletedAt ?? message?.deleted_at ?? null,
  };
}

function upsertMessage(list, incoming) {
  const index = list.findIndex((item) => item.id === incoming.id);
  if (index < 0) return [...list, incoming];
  const copy = [...list];
  copy[index] = incoming;
  return copy;
}

function isWithinEditWindow(message, nowMs = Date.now()) {
  const createdAtMs = new Date(message?.createdAt ?? '').getTime();
  if (!Number.isFinite(createdAtMs)) return false;
  return nowMs - createdAtMs <= MESSAGE_EDIT_WINDOW_MS;
}

function canEditMessage(message, role, nowMs = Date.now()) {
  return message?.senderRole === role && !message?.deletedAt && message?.payload?.type === 'text' && isWithinEditWindow(message, nowMs);
}

function canDeleteMessage(message, role, nowMs = Date.now()) {
  return message?.senderRole === role && !message?.deletedAt && message?.payload?.type !== 'deleted' && isWithinEditWindow(message, nowMs);
}

function MessagePayloadBody({ payload }) {
  if (!payload || payload.type === 'text') return <p className="text-sm whitespace-pre-wrap break-words">{payload?.text ?? ''}</p>;
  if (payload.type === 'deleted') return <p className="text-sm italic text-slate-muted">Message deleted</p>;
  if (payload.type === 'image') {
    return (
      <div className="space-y-2">
        {payload.text ? <p className="text-sm whitespace-pre-wrap break-words">{payload.text}</p> : null}
        {payload.fileUrl ? (
          <a href={payload.fileUrl} target="_blank" rel="noreferrer" className="block">
            <img src={payload.fileUrl} alt={payload.fileName || 'Photo'} className="max-h-56 rounded-lg border border-gray-200 object-cover" loading="lazy" />
          </a>
        ) : null}
        <p className="text-[11px] text-slate-dim">{payload.fileName || 'Photo'} {payload.size ? `- ${formatFileSize(payload.size)}` : ''}</p>
      </div>
    );
  }
  if (payload.type === 'file') {
    return (
      <div className="space-y-1">
        {payload.text ? <p className="text-sm whitespace-pre-wrap break-words">{payload.text}</p> : null}
        <a href={payload.fileUrl} target="_blank" rel="noreferrer" className="text-sm text-orange-500 hover:text-orange-600 underline break-all">
          {payload.fileName || 'Open attachment'}
        </a>
        <p className="text-[11px] text-slate-dim">{payload.mimeType || 'File'} {payload.size ? `- ${formatFileSize(payload.size)}` : ''}</p>
      </div>
    );
  }
  if (payload.type === 'location') {
    const mapLink = payload.mapUrl || (Number.isFinite(Number(payload.latitude)) && Number.isFinite(Number(payload.longitude))
      ? `https://maps.google.com/?q=${payload.latitude},${payload.longitude}` : '');
    return (
      <div className="space-y-1">
        <p className="text-sm">{payload.label || 'Shared location'}</p>
        {mapLink ? <a href={mapLink} target="_blank" rel="noreferrer" className="text-sm text-orange-500 hover:text-orange-600 underline">Open in map</a> : null}
      </div>
    );
  }
  return <p className="text-sm whitespace-pre-wrap break-words">{payload.text ?? ''}</p>;
}

function updateConversationPreview(list, nextMessage) {
  return list.map((item) => {
    if (item.id !== nextMessage.conversationId) return item;
    const lastAtMs = new Date(item.last_at ?? '').getTime();
    const messageAtMs = new Date(nextMessage.createdAt ?? '').getTime();
    const shouldUpdate = !Number.isFinite(lastAtMs) || !Number.isFinite(messageAtMs) || messageAtMs >= lastAtMs;
    if (!shouldUpdate) return item;
    return { ...item, last_message: nextMessage.content, last_at: nextMessage.createdAt ?? item.last_at };
  });
}

export default function PortalMessagesPage({
  role,
  counterpartNameKey,
  counterpartAvatarKey = '',
  counterpartFallbackLabel,
  typingLabel,
  conversationTitle = 'Messages',
  emptyConversationsText = 'No conversations yet.',
  emptySelectionText = 'Select a conversation to start messaging.',
  sendPlaceholder = 'Type your message...',
  sendButtonClassName = '',
  showVerifiedBadge = false,
  headerMetaKey = '',
  headerMetaFallback = '',
  syncConversationWithQuery = false,
  autoSelectFirstConversation = false,
  bootstrapConversationFromQuery = false,
  listConversations,
  getConversationMessages,
  sendConversationMessage,
  updateConversationMessage,
  deleteConversationMessage,
  uploadConversationAttachment,
  createConversation,
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const { socket, connected } = useSocket() ?? {};
  const [isMobile, setIsMobile] = useState(() => (typeof window !== 'undefined' ? window.innerWidth < DESKTOP_BREAKPOINT : false));

  const [conversations, setConversations] = useState([]);
  const [messages, setMessages] = useState([]);
  const [loadingConversations, setLoadingConversations] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [conversationError, setConversationError] = useState('');
  const [messageError, setMessageError] = useState('');
  const [activeConversationId, setActiveConversationId] = useState(syncConversationWithQuery ? searchParams.get('conversation') ?? '' : '');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [isOtherTyping, setIsOtherTyping] = useState(false);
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
  const emojiContainerRef = useRef(null);

  const conversationQuery = searchParams.get('conversation');
  const sellerIdQuery = searchParams.get('sellerId');
  const productIdQuery = searchParams.get('productId');

  const activeConversation = useMemo(
    () => conversations.find((item) => item.id === activeConversationId) ?? null,
    [conversations, activeConversationId]
  );

  const showConversationList = !isMobile || !activeConversationId;
  const showChatPanel = !isMobile || Boolean(activeConversationId);

  const applyConversationToQuery = useCallback((conversationId) => {
    if (!syncConversationWithQuery) return;
    const params = new URLSearchParams(searchParams);
    if (conversationId) params.set('conversation', conversationId);
    else params.delete('conversation');
    params.delete('sellerId');
    params.delete('productId');
    setSearchParams(params, { replace: true });
  }, [searchParams, setSearchParams, syncConversationWithQuery]);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < DESKTOP_BREAKPOINT);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const refreshConversations = useCallback(async () => {
    const data = await listConversations();
    const list = data?.conversations ?? [];
    setConversations(list);
    return list;
  }, [listConversations]);

  useEffect(() => {
    let ignore = false;
    async function bootstrapConversations() {
      try {
        setLoadingConversations(true);
        setConversationError('');
        const list = (await listConversations())?.conversations ?? [];
        if (ignore) return;
        setConversations(list);
        setActiveConversationId((prev) => {
          if (syncConversationWithQuery && conversationQuery) return conversationQuery;
          if (prev) return prev;
          if (autoSelectFirstConversation && !isMobile && list.length > 0) return list[0].id;
          return '';
        });
      } catch (err) {
        if (!ignore) setConversationError(err.message ?? 'Failed to load conversations.');
      } finally {
        if (!ignore) setLoadingConversations(false);
      }
    }
    bootstrapConversations();
    return () => { ignore = true; };
  }, [autoSelectFirstConversation, conversationQuery, isMobile, listConversations, syncConversationWithQuery]);

  useEffect(() => {
    if (!syncConversationWithQuery) return;
    if (conversationQuery && conversationQuery !== activeConversationId) setActiveConversationId(conversationQuery);
  }, [activeConversationId, conversationQuery, syncConversationWithQuery]);

  useEffect(() => {
    if (!bootstrapConversationFromQuery || !syncConversationWithQuery) return;
    if (conversationQuery || !sellerIdQuery || !productIdQuery || !createConversation) return;
    let ignore = false;
    async function openConversationForProduct() {
      try {
        const data = await createConversation({ sellerId: sellerIdQuery, productId: productIdQuery });
        if (ignore) return;
        const conversationId = data?.conversationId ?? '';
        if (!conversationId) return;
        applyConversationToQuery(conversationId);
        setActiveConversationId(conversationId);
        await refreshConversations();
      } catch (err) {
        if (!ignore) setConversationError(err.message ?? 'Failed to start conversation.');
      }
    }
    openConversationForProduct();
    return () => { ignore = true; };
  }, [applyConversationToQuery, bootstrapConversationFromQuery, conversationQuery, createConversation, productIdQuery, refreshConversations, sellerIdQuery, syncConversationWithQuery]);

  useEffect(() => {
    if (!activeConversationId) {
      setMessages([]);
      return;
    }
    let ignore = false;
    async function loadMessages() {
      try {
        setLoadingMessages(true);
        setMessageError('');
        const data = await getConversationMessages(activeConversationId);
        if (ignore) return;
        setMessages((data?.messages ?? []).map(normalizeMessage));
        setConversations((prev) => prev.map((item) => (item.id === activeConversationId ? { ...item, unread: 0 } : item)));
      } catch (err) {
        if (!ignore) setMessageError(err.message ?? 'Failed to load messages.');
      } finally {
        if (!ignore) setLoadingMessages(false);
      }
    }
    loadMessages();
    return () => { ignore = true; };
  }, [activeConversationId, getConversationMessages]);

  useEffect(() => {
    if (!socket || !activeConversationId) return undefined;
    socketEvents.joinConversation(activeConversationId);
    const onMessageReceived = (payload) => {
      const next = normalizeMessage(payload);
      if (!next.conversationId) return;
      setConversations((prev) => prev.map((item) => (item.id === next.conversationId
        ? { ...item, last_message: next.content, last_at: next.createdAt, unread: next.conversationId === activeConversationId ? 0 : Number(item.unread ?? 0) + 1 }
        : item)));
      if (next.conversationId !== activeConversationId) return;
      setMessages((prev) => upsertMessage(prev, next));
      setIsOtherTyping(false);
    };
    const onMessageUpdated = (payload) => {
      const next = normalizeMessage(payload);
      if (!next.conversationId) return;
      setConversations((prev) => updateConversationPreview(prev, next));
      if (next.conversationId !== activeConversationId) return;
      setMessages((prev) => upsertMessage(prev, next));
      if (editingMessageId && next.id === editingMessageId) {
        setEditingMessageId('');
        setEditDraft('');
      }
    };
    const onMessageDeleted = (payload) => {
      const next = normalizeMessage(payload);
      if (!next.conversationId) return;
      setConversations((prev) => updateConversationPreview(prev, next));
      if (next.conversationId !== activeConversationId) return;
      setMessages((prev) => upsertMessage(prev, next));
    };
    const onTyping = (payload) => {
      if (payload?.conversationId !== activeConversationId) return;
      setIsOtherTyping(Boolean(payload?.isTyping));
    };
    socket.on('message:received', onMessageReceived);
    socket.on('message:updated', onMessageUpdated);
    socket.on('message:edited', onMessageUpdated);
    socket.on('message:deleted', onMessageDeleted);
    socket.on('typing', onTyping);
    return () => {
      socket.off('message:received', onMessageReceived);
      socket.off('message:updated', onMessageUpdated);
      socket.off('message:edited', onMessageUpdated);
      socket.off('message:deleted', onMessageDeleted);
      socket.off('typing', onTyping);
      socketEvents.leaveConversation(activeConversationId);
      setIsOtherTyping(false);
    };
  }, [socket, activeConversationId, editingMessageId]);

  useEffect(() => {
    if (!socket) return undefined;

    let cancelled = false;
    const synchronizeAfterReconnect = async () => {
      try {
        const [conversationData, messageData] = await Promise.all([
          listConversations(),
          activeConversationId ? getConversationMessages(activeConversationId) : Promise.resolve(null),
        ]);
        if (cancelled) return;

        setConversations(conversationData?.conversations ?? []);
        if (activeConversationId && messageData) {
          setMessages((messageData.messages ?? []).map(normalizeMessage));
          setConversations((previous) => previous.map((item) => (
            item.id === activeConversationId ? { ...item, unread: 0 } : item
          )));
        }
      } catch (err) {
        if (!cancelled) setMessageError(err.message ?? 'Failed to synchronize messages after reconnect.');
      }
    };

    const onConnect = () => {
      // Durable conversation/message state is the recovery source. Socket.IO
      // room restoration is handled by the socket service separately.
      void synchronizeAfterReconnect();
    };

    socket.on('connect', onConnect);
    return () => {
      cancelled = true;
      socket.off('connect', onConnect);
    };
  }, [socket, activeConversationId, getConversationMessages, listConversations]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages, activeConversationId]);

  useEffect(() => () => {
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
  }, []);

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
    if (!emojiOpen || isMobile) return undefined;
    const onDocumentClick = (event) => {
      if (emojiContainerRef.current?.contains(event.target)) return;
      setEmojiOpen(false);
    };
    document.addEventListener('mousedown', onDocumentClick);
    return () => document.removeEventListener('mousedown', onDocumentClick);
  }, [emojiOpen, isMobile]);

  function selectConversation(conversationId) {
    setActiveConversationId(conversationId);
    applyConversationToQuery(conversationId);
  }

  function handleBackToConversations() {
    setActiveConversationId('');
    applyConversationToQuery('');
  }

  function appendEmoji(emoji) {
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
    if (!canEditMessage(message, role, nowMs)) return;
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

  async function handleSendMessage(event) {
    event.preventDefault();
    if (!activeConversationId || !draft.trim()) return;
    const content = draft.trim();
    setDraft('');
    try {
      setSending(true);
      setMessageError('');
      const data = await sendConversationMessage(activeConversationId, content);
      const sent = normalizeMessage({ ...data?.message, senderRole: role, conversationId: activeConversationId });
      setMessages((prev) => upsertMessage(prev, sent));
      setConversations((prev) => updateConversationPreview(prev, sent));
      socketEvents.typing(activeConversationId, false);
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
      const data = await updateConversationMessage(editingMessageId, nextContent);
      const updated = normalizeMessage(data?.message);
      setMessages((prev) => upsertMessage(prev, updated));
      setConversations((prev) => updateConversationPreview(prev, updated));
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
      const data = await deleteConversationMessage(message.id);
      const updated = normalizeMessage(data?.message);
      setMessages((prev) => upsertMessage(prev, updated));
      setConversations((prev) => updateConversationPreview(prev, updated));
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
    const data = await sendConversationMessage(activeConversationId, content);
    const sent = normalizeMessage({ ...data?.message, senderRole: role, conversationId: activeConversationId });
    setMessages((prev) => upsertMessage(prev, sent));
    setConversations((prev) => updateConversationPreview(prev, sent));
    socketEvents.typing(activeConversationId, false);
  }

  async function handleAttachmentSelected(event, mode = 'file') {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !activeConversationId) return;
    try {
      setSending(true);
      setMessageError('');
      const upload = await uploadConversationAttachment(activeConversationId, file);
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
        navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 12000 });
      });
      const latitude = Number(position.coords.latitude);
      const longitude = Number(position.coords.longitude);
      const mapUrl = `https://maps.google.com/?q=${latitude},${longitude}`;
      await sendRichPayload({ type: 'location', latitude, longitude, mapUrl, label: 'Shared live location' });
    } catch (err) {
      setMessageError(err?.message || 'Unable to share location.');
    } finally {
      setLocationLoading(false);
      setSending(false);
    }
  }

  const headerPill = useMemo(() => {
    if (!activeConversation) return null;
    if (showVerifiedBadge) {
      const verified = Boolean(activeConversation?.seller_verified);
      return <Badge color={verified ? 'green' : 'gray'}>{verified ? 'Verified Seller' : 'Seller'}</Badge>;
    }
    if (!headerMetaKey) return null;
    const label = String(activeConversation?.[headerMetaKey] ?? '').trim() || headerMetaFallback || counterpartFallbackLabel;
    return (
      <span
        className="inline-flex items-center rounded-full px-3 py-1 text-xs"
        style={{
          border: '1px solid var(--sv-border-bright, rgba(100,116,139,0.4))',
          background: 'var(--sv-accent-pale, rgba(15,23,42,0.08))',
          color: 'var(--sv-accent, #1f2937)',
        }}
      >
        {label}
      </span>
    );
  }, [activeConversation, counterpartFallbackLabel, headerMetaFallback, headerMetaKey, showVerifiedBadge]);

  return (
    <div className="grid gap-4 lg:grid-cols-[320px_1fr] min-h-[72vh] pb-6">
      {showConversationList ? (
        <aside className="glass rounded-2xl border border-gray-200 overflow-hidden min-w-0 min-h-[70vh]">
          <div className="px-4 py-3 border-b border-gray-200">
            <h1 className="text-xl font-display font-semibold">{conversationTitle}</h1>
            <p className="text-xs text-slate-dim mt-1">{connected ? 'Live updates connected' : 'Offline mode'}</p>
          </div>
          {loadingConversations ? (
            <div className="p-6 flex justify-center"><Spinner /></div>
          ) : conversationError ? (
            <div className="m-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-600">{conversationError}</div>
          ) : conversations.length === 0 ? (
            <div className="p-4 text-sm text-slate-muted">{emptyConversationsText}</div>
          ) : (
            <div className="max-h-[calc(100vh-14rem)] lg:max-h-[65vh] overflow-y-auto">
              {conversations.map((conversation) => {
                const isActive = conversation.id === activeConversationId;
                const counterpartName = String(conversation?.[counterpartNameKey] ?? '').trim() || counterpartFallbackLabel;
                return (
                  <button
                    key={conversation.id}
                    type="button"
                    onClick={() => selectConversation(conversation.id)}
                    className={`w-full text-left px-4 py-3 border-b border-gray-100 transition-colors ${isActive ? 'bg-orange-50' : 'hover:bg-gray-50'}`}
                  >
                    <div className="flex items-center gap-3">
                      <Avatar
                        src={counterpartAvatarKey ? conversation[counterpartAvatarKey] : null}
                        alt={counterpartName}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-medium text-sm truncate">{counterpartName}</p>
                          {conversation.unread ? <Badge color="gold">{conversation.unread}</Badge> : null}
                        </div>
                        <p className="text-xs text-slate-muted truncate">{conversation.product_name}</p>
                        <p className="text-xs text-slate-dim truncate mt-1">{getMessagePreview(conversation.last_message)}</p>
                        <p className="text-[11px] text-slate-dim mt-1">{conversation.last_at ? timeAgo(conversation.last_at) : 'Just created'}</p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </aside>
      ) : null}

      {showChatPanel ? (
        <section className="glass rounded-2xl border border-gray-200 flex flex-col overflow-hidden min-w-0 min-h-[70vh]">
          {!activeConversation ? (
            <div className="flex-1 flex items-center justify-center p-8 text-center text-slate-muted">{emptySelectionText}</div>
          ) : (
            <>
              <header className="px-4 py-3 border-b border-gray-200">
                {isMobile ? (
                  <button type="button" onClick={handleBackToConversations} className="inline-flex items-center gap-2 text-xs text-orange-500 hover:text-orange-600 mb-2">
                    Back to Conversations
                  </button>
                ) : null}
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="font-semibold truncate">{String(activeConversation?.[counterpartNameKey] ?? '').trim() || counterpartFallbackLabel}</h2>
                    <p className="text-xs text-slate-dim truncate">{activeConversation.product_name}</p>
                  </div>
                  {headerPill}
                </div>
              </header>

              <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
                {loadingMessages ? (
                  <div className="h-full flex items-center justify-center"><Spinner /></div>
                ) : (
                  <>
                    {messages.map((message) => {
                      const mine = message.senderRole === role;
                      const isEditing = editingMessageId === message.id;
                      const canEdit = canEditMessage(message, role, nowMs);
                      const canDelete = canDeleteMessage(message, role, nowMs);
                      return (
                        <div key={message.id} className={`flex items-end gap-2 ${mine ? 'justify-end' : 'justify-start'}`}>
                          {!mine && (
                            <Avatar
                              src={message.senderAvatarUrl}
                              alt={message.senderName || counterpartFallbackLabel}
                              size="sm"
                            />
                          )}
                          <div className={mine ? 'chat-bubble-buyer' : 'chat-bubble-seller'}>
                            {isEditing ? (
                              <div className="space-y-2">
                                <textarea value={editDraft} onChange={(event) => setEditDraft(event.target.value)} rows={3} className="form-input w-full resize-y min-h-[72px]" placeholder="Edit your message..." />
                                <div className="flex items-center justify-end gap-2">
                                  <button type="button" onClick={cancelEditMessage} className="px-2.5 py-1.5 rounded-md border border-gray-200 text-xs text-slate-muted hover:text-slate-text hover:bg-gray-100" disabled={updatingMessageId === message.id}>Cancel</button>
                                  <Button type="button" size="sm" loading={updatingMessageId === message.id} onClick={handleSaveEditedMessage} disabled={!editDraft.trim()}>Save</Button>
                                </div>
                              </div>
                            ) : (
                              <MessagePayloadBody payload={message.payload} />
                            )}
                            <p className="text-[11px] text-slate-dim mt-1">
                              {dateTime(message.createdAt)}
                              {message.deletedAt ? ' - deleted' : ''}
                              {!message.deletedAt && message.editedAt ? ' - edited' : ''}
                              {mine && !canEdit && !canDelete ? ' - locked' : ''}
                            </p>
                            {!isEditing && mine && (canEdit || canDelete) ? (
                              <div className="mt-1.5 flex items-center justify-end gap-2">
                                {canEdit ? <button type="button" onClick={() => startEditMessage(message)} className="text-[11px] text-slate-dim hover:text-slate-text underline underline-offset-2">Edit</button> : null}
                                {canDelete ? <button type="button" onClick={() => handleDeleteMessage(message)} className="text-[11px] text-red-500 hover:text-red-600 underline underline-offset-2" disabled={updatingMessageId === message.id}>{updatingMessageId === message.id ? 'Deleting...' : 'Delete'}</button> : null}
                              </div>
                            ) : null}
                          </div>
                          {mine && (
                            <Avatar
                              src={null}
                              alt=""
                              size="sm"
                              className="opacity-0 pointer-events-none"
                            />
                          )}
                        </div>
                      );
                    })}
                    {isOtherTyping ? <p className="text-xs text-slate-dim">{typingLabel}</p> : null}
                    <div ref={messagesEndRef} />
                  </>
                )}
              </div>

              {messageError ? (
                <div className="px-4 py-2 text-sm text-red-600 border-t border-red-200 bg-red-50">{messageError}</div>
              ) : null}

              <form onSubmit={handleSendMessage} className="p-4 border-t border-gray-200">
                <p className="text-[11px] text-slate-dim mb-2">You can edit or delete your own sent messages within 7 minutes.</p>
                <input ref={imageInputRef} type="file" accept="image/*" className="hidden" onChange={(event) => handleAttachmentSelected(event, 'image')} />
                <input ref={fileInputRef} type="file" className="hidden" onChange={(event) => handleAttachmentSelected(event, 'file')} />

                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" onClick={() => imageInputRef.current?.click()} disabled={!activeConversationId || sending} className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-gray-200 text-xs text-slate-muted hover:text-slate-text hover:bg-gray-100 disabled:opacity-50" title="Add photo">Photo</button>
                  <button type="button" onClick={() => fileInputRef.current?.click()} disabled={!activeConversationId || sending} className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-gray-200 text-xs text-slate-muted hover:text-slate-text hover:bg-gray-100 disabled:opacity-50" title="Add file">File</button>
                  <button type="button" onClick={handleShareLocation} disabled={!activeConversationId || sending || locationLoading} className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-gray-200 text-xs text-slate-muted hover:text-slate-text hover:bg-gray-100 disabled:opacity-50" title="Share location">{locationLoading ? 'Locating...' : 'Location'}</button>
                </div>

                <div className="mt-2 flex items-center gap-2">
                  <div ref={emojiContainerRef} className="relative flex-1 min-w-0">
                    <input ref={draftInputRef} type="text" value={draft} onChange={handleDraftChange} placeholder={sendPlaceholder} className="form-input pr-11" />
                    <button type="button" onClick={() => setEmojiOpen((prev) => !prev)} disabled={!activeConversationId || sending} className="absolute right-2 top-1/2 -translate-y-1/2 h-8 w-8 rounded-md border border-gray-200 text-slate-muted hover:text-slate-text hover:bg-gray-100 disabled:opacity-50 inline-flex items-center justify-center" title={`Emoji (${CHAT_EMOJI_COUNT})`}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                        <circle cx="12" cy="12" r="9" />
                        <path d="M8 14s1.5 2 4 2 4-2 4-2" />
                        <line x1="9" y1="10" x2="9.01" y2="10" />
                        <line x1="15" y1="10" x2="15.01" y2="10" />
                      </svg>
                    </button>
                    {!isMobile && emojiOpen ? (
                      <div className="absolute bottom-12 right-0 z-30 w-[360px] max-w-[calc(100vw-2rem)] rounded-xl border border-gray-200 bg-white shadow-xl overflow-hidden">
                        <div className="px-3 py-2 border-b border-gray-200 flex items-center justify-between text-xs text-slate-muted"><span>Emoji Library</span><span>{CHAT_EMOJI_COUNT} emojis</span></div>
                        <div className="h-[280px] overflow-y-auto p-2">
                          <div className="grid grid-cols-9 gap-1">
                            {CHAT_EMOJIS.map((emoji) => (
                              <button key={emoji} type="button" onClick={() => appendEmoji(emoji)} className="h-8 w-8 rounded-md text-lg leading-none hover:bg-gray-100" title={`Insert ${emoji}`}>{emoji}</button>
                            ))}
                          </div>
                        </div>
                      </div>
                    ) : null}
                  </div>
                  <Button type="submit" className={`shrink-0 ${sendButtonClassName}`} loading={sending} disabled={!draft.trim()}>Send</Button>
                </div>
              </form>
            </>
          )}
        </section>
      ) : null}

      {isMobile && emojiOpen ? (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[1px] flex items-end" onClick={() => setEmojiOpen(false)}>
          <div className="w-full h-[52vh] max-h-[430px] rounded-t-2xl border-t border-x border-gray-200 bg-white flex flex-col" onClick={(event) => event.stopPropagation()}>
            <div className="px-4 py-3 border-b border-gray-200 flex items-center justify-between">
              <div>
                <p className="text-sm font-medium">Emoji Library</p>
                <p className="text-xs text-slate-dim">{CHAT_EMOJI_COUNT} emojis available</p>
              </div>
              <button type="button" onClick={() => setEmojiOpen(false)} className="h-8 w-8 inline-flex items-center justify-center rounded-md border border-gray-200 text-slate-muted hover:text-slate-text hover:bg-gray-100">X</button>
            </div>
            <div className="flex-1 overflow-y-auto p-3">
              <div className="grid grid-cols-8 gap-1.5">
                {CHAT_EMOJIS.map((emoji) => (
                  <button key={emoji} type="button" onClick={() => appendEmoji(emoji)} className="h-9 w-9 rounded-md text-xl leading-none hover:bg-gray-100" title={`Insert ${emoji}`}>{emoji}</button>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
