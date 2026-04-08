import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useSocket } from '../../context/SocketContext';
import Button from '../../components/ui/Button';
import Spinner from '../../components/ui/Spinner';
import Badge from '../../components/ui/Badge';
import { messagesAPI } from '../../services/api';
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

function MessagePayloadBody({ payload }) {
  if (!payload || payload.type === 'text') {
    return <p className="text-sm whitespace-pre-wrap break-words">{payload?.text ?? ''}</p>;
  }

  if (payload.type === 'deleted') {
    return <p className="text-sm italic text-slate-muted">Message deleted</p>;
  }

  if (payload.type === 'image') {
    return (
      <div className="space-y-2">
        {payload.text ? <p className="text-sm whitespace-pre-wrap break-words">{payload.text}</p> : null}
        {payload.fileUrl ? (
          <a href={payload.fileUrl} target="_blank" rel="noreferrer" className="block">
            <img
              src={payload.fileUrl}
              alt={payload.fileName || 'Photo'}
              className="max-h-52 rounded-lg border border-navy-400/30 object-cover"
              loading="lazy"
            />
          </a>
        ) : null}
        <p className="text-[11px] text-slate-dim">
          {payload.fileName || 'Photo'} {payload.size ? `• ${formatFileSize(payload.size)}` : ''}
        </p>
      </div>
    );
  }

  if (payload.type === 'file') {
    return (
      <div className="space-y-1">
        {payload.text ? <p className="text-sm whitespace-pre-wrap break-words">{payload.text}</p> : null}
        <a
          href={payload.fileUrl}
          target="_blank"
          rel="noreferrer"
          className="text-sm text-gold-300 hover:text-gold-200 underline break-all"
        >
          {payload.fileName || 'Open attachment'}
        </a>
        <p className="text-[11px] text-slate-dim">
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
      <div className="space-y-1">
        <p className="text-sm">{payload.label || 'Shared location'}</p>
        {mapLink ? (
          <a
            href={mapLink}
            target="_blank"
            rel="noreferrer"
            className="text-sm text-gold-300 hover:text-gold-200 underline"
          >
            Open in map
          </a>
        ) : null}
      </div>
    );
  }

  return <p className="text-sm whitespace-pre-wrap break-words">{payload.text ?? ''}</p>;
}

export default function MessagesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { socket, connected } = useSocket() ?? {};

  const [conversations, setConversations] = useState([]);
  const [messages, setMessages] = useState([]);
  const [loadingConversations, setLoadingConversations] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [conversationError, setConversationError] = useState('');
  const [messageError, setMessageError] = useState('');
  const [activeConversationId, setActiveConversationId] = useState(searchParams.get('conversation') ?? '');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [isSellerTyping, setIsSellerTyping] = useState(false);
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

  const conversationQuery = searchParams.get('conversation');
  const sellerIdQuery = searchParams.get('sellerId');
  const productIdQuery = searchParams.get('productId');

  const loadConversations = useCallback(async () => {
    const data = await messagesAPI.listConversations();
    setConversations(data.conversations ?? []);
  }, []);

  useEffect(() => {
    let ignore = false;

    async function bootstrapConversations() {
      try {
        setLoadingConversations(true);
        setConversationError('');
        const data = await messagesAPI.listConversations();
        if (ignore) return;
        setConversations(data.conversations ?? []);
      } catch (err) {
        if (!ignore) setConversationError(err.message ?? 'Failed to load conversations.');
      } finally {
        if (!ignore) setLoadingConversations(false);
      }
    }

    bootstrapConversations();
    return () => { ignore = true; };
  }, []);

  useEffect(() => {
    if (conversationQuery && conversationQuery !== activeConversationId) {
      setActiveConversationId(conversationQuery);
    }
  }, [conversationQuery, activeConversationId]);

  useEffect(() => {
    if (conversationQuery || !sellerIdQuery || !productIdQuery) return;

    let ignore = false;
    async function openConversationForProduct() {
      try {
        const data = await messagesAPI.createConversation({
          sellerId: sellerIdQuery,
          productId: productIdQuery,
        });
        if (ignore) return;

        const params = new URLSearchParams(searchParams);
        params.set('conversation', data.conversationId);
        params.delete('sellerId');
        params.delete('productId');
        setSearchParams(params, { replace: true });
        setActiveConversationId(data.conversationId);
        await loadConversations();
      } catch (err) {
        if (!ignore) setConversationError(err.message ?? 'Failed to start conversation.');
      }
    }

    openConversationForProduct();
    return () => { ignore = true; };
  }, [
    conversationQuery,
    sellerIdQuery,
    productIdQuery,
    searchParams,
    setSearchParams,
    loadConversations,
  ]);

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
        const data = await messagesAPI.getMessages(activeConversationId);
        if (ignore) return;
        setMessages((data.messages ?? []).map(normalizeMessage));
        setConversations((prev) =>
          prev.map((item) =>
            item.id === activeConversationId ? { ...item, unread: 0 } : item
          )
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
    if (!socket || !activeConversationId) return;

    socketEvents.joinConversation(activeConversationId);

    const onMessageReceived = (payload) => {
      const next = normalizeMessage(payload);
      const convId = next.conversationId;

      setConversations((prev) =>
        prev.map((item) =>
          item.id === convId
            ? {
                ...item,
                last_message: next.content,
                last_at: next.createdAt,
                unread: convId === activeConversationId
                  ? 0
                  : Number(item.unread ?? 0) + 1,
              }
            : item
        )
      );

      if (convId !== activeConversationId) return;
      setMessages((prev) => upsertMessage(prev, next));
      setIsSellerTyping(false);
    };

    const onMessageUpdated = (payload) => {
      const next = normalizeMessage(payload);
      const convId = next.conversationId;
      if (!convId) return;

      setConversations((prev) =>
        prev.map((item) => {
          if (item.id !== convId) return item;
          const lastAtMs = new Date(item.last_at ?? '').getTime();
          const messageAtMs = new Date(next.createdAt ?? '').getTime();
          const shouldUpdatePreview =
            !Number.isFinite(lastAtMs)
            || !Number.isFinite(messageAtMs)
            || messageAtMs >= lastAtMs;

          if (!shouldUpdatePreview) return item;
          return {
            ...item,
            last_message: next.content,
            last_at: next.createdAt ?? item.last_at,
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
      setIsSellerTyping(Boolean(payload?.isTyping));
    };

    socket.on('message:received', onMessageReceived);
    socket.on('message:updated', onMessageUpdated);
    socket.on('typing', onTyping);

    return () => {
      socket.off('message:received', onMessageReceived);
      socket.off('message:updated', onMessageUpdated);
      socket.off('typing', onTyping);
      socketEvents.leaveConversation(activeConversationId);
      setIsSellerTyping(false);
    };
  }, [socket, activeConversationId, editingMessageId]);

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
    if (!emojiOpen) return undefined;
    const onDocumentClick = (event) => {
      if (emojiPanelRef.current?.contains(event.target)) return;
      setEmojiOpen(false);
    };
    document.addEventListener('mousedown', onDocumentClick);
    return () => document.removeEventListener('mousedown', onDocumentClick);
  }, [emojiOpen]);

  const activeConversation = useMemo(
    () => conversations.find((item) => item.id === activeConversationId) ?? null,
    [conversations, activeConversationId]
  );

  function selectConversation(conversationId) {
    setActiveConversationId(conversationId);
    const params = new URLSearchParams(searchParams);
    params.set('conversation', conversationId);
    params.delete('sellerId');
    params.delete('productId');
    setSearchParams(params, { replace: true });
  }

  function syncConversationPreviewWithMessage(next) {
    setConversations((prev) =>
      prev.map((item) => {
        if (item.id !== next.conversationId) return item;
        const lastAtMs = new Date(item.last_at ?? '').getTime();
        const messageAtMs = new Date(next.createdAt ?? '').getTime();
        const shouldUpdatePreview =
          !Number.isFinite(lastAtMs)
          || !Number.isFinite(messageAtMs)
          || messageAtMs >= lastAtMs;

        if (!shouldUpdatePreview) return item;
        return {
          ...item,
          last_message: next.content,
          last_at: next.createdAt ?? item.last_at,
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
    if (!canEditMessage(message, 'buyer', nowMs)) return;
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
      const data = await messagesAPI.sendMessage(activeConversationId, content);
      const sent = normalizeMessage({
        ...data.message,
        senderRole: 'buyer',
        conversationId: activeConversationId,
      });
      setMessages((prev) => upsertMessage(prev, sent));
      setConversations((prev) =>
        prev.map((item) =>
          item.id === activeConversationId
            ? { ...item, last_message: sent.content, last_at: sent.createdAt }
            : item
        )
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
      const data = await messagesAPI.updateMessage(editingMessageId, nextContent);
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
      const data = await messagesAPI.deleteMessage(message.id);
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
    const data = await messagesAPI.sendMessage(activeConversationId, content);
    const sent = normalizeMessage({
      ...data.message,
      senderRole: 'buyer',
      conversationId: activeConversationId,
    });
    setMessages((prev) => upsertMessage(prev, sent));
    setConversations((prev) =>
      prev.map((item) =>
        item.id === activeConversationId
          ? { ...item, last_message: sent.content, last_at: sent.createdAt }
          : item
      )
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
      const upload = await messagesAPI.uploadAttachment(activeConversationId, file);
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

  return (
    <div className="grid gap-5 lg:grid-cols-[320px_1fr] pb-6 min-h-[70vh]">
      <aside className="glass rounded-2xl border border-navy-400/30 overflow-hidden">
        <div className="px-4 py-3 border-b border-navy-400/20">
          <h1 className="text-xl font-display font-semibold">Messages</h1>
          <p className="text-xs text-slate-dim mt-1">
            {connected ? 'Live updates connected' : 'Offline mode'}
          </p>
        </div>

        {loadingConversations ? (
          <div className="p-6 flex justify-center">
            <Spinner />
          </div>
        ) : conversationError ? (
          <div className="m-3 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">
            {conversationError}
          </div>
        ) : conversations.length === 0 ? (
          <div className="p-4 text-sm text-slate-muted">No conversations yet.</div>
        ) : (
          <div className="max-h-[65vh] overflow-y-auto">
            {conversations.map((conversation) => {
              const isActive = conversation.id === activeConversationId;
              return (
                <button
                  key={conversation.id}
                  type="button"
                  onClick={() => selectConversation(conversation.id)}
                  className={`w-full text-left px-4 py-3 border-b border-navy-400/10 transition-colors ${
                    isActive ? 'bg-gold-400/10' : 'hover:bg-navy-500/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-medium text-sm truncate">{conversation.seller_name}</p>
                    {conversation.unread ? <Badge color="gold">{conversation.unread}</Badge> : null}
                  </div>
                  <p className="text-xs text-slate-muted truncate">{conversation.product_name}</p>
                  <p className="text-xs text-slate-dim truncate mt-1">
                    {getMessagePreview(conversation.last_message)}
                  </p>
                  <p className="text-[11px] text-slate-dim mt-1">
                    {conversation.last_at ? timeAgo(conversation.last_at) : 'Just created'}
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </aside>

      <section className="glass rounded-2xl border border-navy-400/30 flex flex-col overflow-hidden">
        {!activeConversation ? (
          <div className="flex-1 flex items-center justify-center p-8 text-center text-slate-muted">
            Select a conversation to start messaging.
          </div>
        ) : (
          <>
            <header className="px-5 py-4 border-b border-navy-400/20">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-semibold">{activeConversation.seller_name}</h2>
                  <p className="text-xs text-slate-dim">{activeConversation.product_name}</p>
                </div>
                <Badge color={activeConversation.seller_verified ? 'green' : 'gray'}>
                  {activeConversation.seller_verified ? 'Verified Seller' : 'Seller'}
                </Badge>
              </div>
            </header>

            <div className="flex-1 min-h-[320px] max-h-[55vh] overflow-y-auto p-4 space-y-3">
              {loadingMessages ? (
                <div className="h-full flex items-center justify-center">
                  <Spinner />
                </div>
              ) : (
                <>
                  {messages.map((message) => {
                    const mine = message.senderRole === 'buyer';
                    const isEditing = editingMessageId === message.id;
                    const canEdit = canEditMessage(message, 'buyer', nowMs);
                    const canDelete = canDeleteMessage(message, 'buyer', nowMs);
                    return (
                      <div key={message.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                        <div className={mine ? 'chat-bubble-buyer' : 'chat-bubble-seller'}>
                          {isEditing ? (
                            <div className="space-y-2">
                              <textarea
                                value={editDraft}
                                onChange={(event) => setEditDraft(event.target.value)}
                                rows={3}
                                className="form-input w-full resize-y min-h-[72px]"
                                placeholder="Edit your message..."
                              />
                              <div className="flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={cancelEditMessage}
                                  className="px-2.5 py-1.5 rounded-md border border-navy-400/40 text-xs text-slate-muted hover:text-slate-text hover:bg-navy-700"
                                  disabled={updatingMessageId === message.id}
                                >
                                  Cancel
                                </button>
                                <Button
                                  type="button"
                                  size="sm"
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
                          <p className="text-[11px] text-slate-dim mt-1">
                            {dateTime(message.createdAt)}
                            {message.deletedAt ? ' · deleted' : ''}
                            {!message.deletedAt && message.editedAt ? ' · edited' : ''}
                            {mine && !canEdit && !canDelete ? ' · locked' : ''}
                          </p>
                          {!isEditing && mine && (canEdit || canDelete) ? (
                            <div className="mt-1.5 flex items-center justify-end gap-2">
                              {canEdit ? (
                                <button
                                  type="button"
                                  onClick={() => startEditMessage(message)}
                                  className="text-[11px] text-slate-dim hover:text-slate-text underline underline-offset-2"
                                >
                                  Edit
                                </button>
                              ) : null}
                              {canDelete ? (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteMessage(message)}
                                  className="text-[11px] text-red-300 hover:text-red-200 underline underline-offset-2"
                                  disabled={updatingMessageId === message.id}
                                >
                                  {updatingMessageId === message.id ? 'Deleting...' : 'Delete'}
                                </button>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}

                  {isSellerTyping && (
                    <p className="text-xs text-slate-dim">Seller is typing...</p>
                  )}
                  <div ref={messagesEndRef} />
                </>
              )}
            </div>

            {messageError && (
              <div className="px-4 py-2 text-sm text-red-300 border-t border-red-500/20 bg-red-500/10">
                {messageError}
              </div>
            )}

            <form onSubmit={handleSendMessage} className="p-4 border-t border-navy-400/20 flex items-center gap-2 flex-wrap">
              <p className="w-full text-[11px] text-slate-dim">
                You can edit or delete your own sent messages within 7 minutes.
              </p>
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(event) => handleAttachmentSelected(event, 'image')}
              />
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                onChange={(event) => handleAttachmentSelected(event, 'file')}
              />
              <button
                type="button"
                onClick={() => imageInputRef.current?.click()}
                disabled={!activeConversationId || sending}
                className="px-2.5 py-2 rounded-lg border border-navy-400/40 text-xs text-slate-muted hover:text-slate-text hover:bg-navy-700 disabled:opacity-50"
                title="Add photo"
              >
                Photo
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={!activeConversationId || sending}
                className="px-2.5 py-2 rounded-lg border border-navy-400/40 text-xs text-slate-muted hover:text-slate-text hover:bg-navy-700 disabled:opacity-50"
                title="Add file"
              >
                File
              </button>
              <button
                type="button"
                onClick={handleShareLocation}
                disabled={!activeConversationId || sending || locationLoading}
                className="px-2.5 py-2 rounded-lg border border-navy-400/40 text-xs text-slate-muted hover:text-slate-text hover:bg-navy-700 disabled:opacity-50"
                title="Share location"
              >
                {locationLoading ? 'Locating...' : 'Location'}
              </button>
              <div className="relative" ref={emojiPanelRef}>
                <button
                  type="button"
                  onClick={() => setEmojiOpen((prev) => !prev)}
                  disabled={!activeConversationId || sending}
                  className="px-2.5 py-2 rounded-lg border border-navy-400/40 text-xs text-slate-muted hover:text-slate-text hover:bg-navy-700 disabled:opacity-50"
                  title="Add emoji"
                >
                  Emoji
                </button>
                {emojiOpen ? (
                  <div className="absolute bottom-11 left-0 z-20 w-56 rounded-xl border border-navy-400/40 bg-navy-900/95 p-2 shadow-xl">
                    <div className="grid grid-cols-8 gap-1">
                      {CHAT_EMOJIS.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => appendEmoji(emoji)}
                          className="h-7 w-7 rounded-md text-base leading-none hover:bg-navy-700"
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
                placeholder="Type your message..."
                className="form-input flex-1 min-w-[220px]"
              />
              <Button type="submit" loading={sending} disabled={!draft.trim()}>
                Send
              </Button>
            </form>
          </>
        )}
      </section>
    </div>
  );
}
