import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useSocket } from '../../context/SocketContext';
import Button from '../../components/ui/Button';
import Spinner from '../../components/ui/Spinner';
import Badge from '../../components/ui/Badge';
import { messagesAPI } from '../../services/api';
import { socketEvents } from '../../services/socket';
import { dateTime, timeAgo } from '../../utils/formatters';

function normalizeMessage(message) {
  return {
    id: message.id,
    conversationId: message.conversationId ?? message.conversation_id,
    senderId: message.senderId ?? message.sender_id,
    senderRole: message.senderRole ?? message.sender_role,
    content: message.content,
    createdAt: message.createdAt ?? message.created_at,
  };
}

function upsertMessage(list, incoming) {
  if (list.some((item) => item.id === incoming.id)) return list;
  return [...list, incoming];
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

  const typingTimeoutRef = useRef(null);
  const messagesEndRef = useRef(null);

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

    const onTyping = (payload) => {
      if (payload?.conversationId !== activeConversationId) return;
      setIsSellerTyping(Boolean(payload?.isTyping));
    };

    socket.on('message:received', onMessageReceived);
    socket.on('typing', onTyping);

    return () => {
      socket.off('message:received', onMessageReceived);
      socket.off('typing', onTyping);
      socketEvents.leaveConversation(activeConversationId);
      setIsSellerTyping(false);
    };
  }, [socket, activeConversationId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages, activeConversationId]);

  useEffect(() => () => {
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
  }, []);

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
    } catch (err) {
      setDraft(content);
      setMessageError(err.message ?? 'Failed to send message.');
    } finally {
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
                    {conversation.last_message || 'No messages yet'}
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
                    return (
                      <div key={message.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                        <div className={mine ? 'chat-bubble-buyer' : 'chat-bubble-seller'}>
                          <p className="text-sm">{message.content}</p>
                          <p className="text-[11px] text-slate-dim mt-1">
                            {dateTime(message.createdAt)}
                          </p>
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

            <form onSubmit={handleSendMessage} className="p-4 border-t border-navy-400/20 flex items-center gap-3">
              <input
                type="text"
                value={draft}
                onChange={handleDraftChange}
                placeholder="Type your message..."
                className="form-input flex-1"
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
