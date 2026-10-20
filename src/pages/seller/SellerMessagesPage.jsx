import { useEffect, useRef, useState } from 'react';
import { sellerAPI } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { socketEvents } from '../../services/socket';
import { initials, dateTime } from '../../utils/formatters';

/* ── helpers ── */
function isDeletedPayload(content) {
  if (!content || typeof content !== 'string') return false;
  try { const p = JSON.parse(content); return p?.__tn_message === true && p?.type === 'deleted'; } catch { return false; }
}
function isImageUrl(url) { return /\.(jpe?g|png|webp|gif)(\?.*)?$/i.test(url); }
function isFileMsgPayload(content) {
  if (!content || typeof content !== 'string') return false;
  try { const p = JSON.parse(content); return Boolean(p?.__tn_attachment); } catch { return false; }
}
function parseFilePayload(content) {
  try { return JSON.parse(content); } catch { return null; }
}
function appendMessageOnce(list, message) {
  return list.some((item) => item.id === message?.id) ? list : [...list, message];
}

/* ── Avatar ── */
function Avatar({ name, avatarUrl, size = 36 }) {
  if (avatarUrl) return <img src={avatarUrl} alt={name ?? ''} style={{ width: size, height: size, borderRadius: '50%', objectFit: 'cover', flexShrink: 0, border: '1px solid var(--sv-border-dim)', boxShadow: '0 1px 3px rgba(0,0,0,.08)' }} />;
  return (
    <div style={{ width: size, height: size, borderRadius: '50%', background: 'var(--sv-accent-pale)', border: '1px solid var(--sv-border-bright)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--sv-accent)', fontWeight: 800, fontSize: size * 0.33, fontFamily: 'var(--md-font-display)', flexShrink: 0, boxShadow: '0 1px 3px rgba(0,0,0,.06)' }}>
      {initials(name)}
    </div>
  );
}

/* ── Message bubble ── */
function Bubble({ msg, isMine }) {
  const isDeleted = isDeletedPayload(msg.content);
  const isFile = isFileMsgPayload(msg.content);
  const file = isFile ? parseFilePayload(msg.content) : null;

  const bubbleStyle = {
    maxWidth: '68%',
    padding: isDeleted ? '8px 14px' : (isFile ? '10px 12px' : '10px 14px'),
    borderRadius: isMine ? '18px 18px 4px 18px' : '18px 18px 18px 4px',
    background: isDeleted
      ? 'var(--sv-surface-soft)'
      : isMine
        ? 'var(--sv-accent)'
        : 'var(--sv-surface-soft)',
    color: isDeleted ? 'var(--sv-dim)' : isMine ? '#fff' : 'var(--sv-text)',
    fontSize: 13.5,
    lineHeight: 1.55,
    border: isDeleted ? '1px dashed var(--sv-border-dim)' : isMine ? 'none' : '1px solid var(--sv-border-dim)',
    fontStyle: isDeleted ? 'italic' : 'normal',
    boxShadow: isDeleted ? 'none' : isMine ? '0 2px 10px -4px var(--sv-accent-pale), 0 1px 2px rgba(0,0,0,.05)' : '0 1px 4px rgba(0,0,0,.04)',
    transition: 'background .25s, box-shadow .18s, transform .12s',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: isMine ? 'flex-end' : 'flex-start', gap: 4 }}>
      <div className={isDeleted ? '' : 'sv-bubble-hover'} style={bubbleStyle}>
        {isDeleted ? (
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <i className="ti ti-ban" style={{ fontSize: 13 }} /> Message deleted
          </span>
        ) : isFile && file ? (
          file.kind === 'image' ? (
            <img src={file.url} alt={file.fileName} style={{ maxWidth: 220, maxHeight: 200, borderRadius: 10, display: 'block', objectFit: 'cover' }} />
          ) : (
            <a href={file.url} target="_blank" rel="noreferrer" style={{ display: 'flex', alignItems: 'center', gap: 8, color: isMine ? '#fff' : 'var(--sv-accent)', textDecoration: 'none', fontWeight: 700, fontSize: 13 }}>
              <i className="ti ti-paperclip" /> {file.fileName || 'Attachment'}
            </a>
          )
        ) : (
          msg.content
        )}
      </div>
      <span style={{ fontSize: 10.5, color: 'var(--sv-dim)', margin: isMine ? '0 4px 0 0' : '0 0 0 4px' }}>
        {dateTime(msg.created_at)}
        {msg.edited_at && !isDeleted && ' · edited'}
      </span>
    </div>
  );
}

/* ── Conversation row ── */
function ConvRow({ conv, isActive, onClick }) {
  const name = conv.buyer_name || conv.buyer_email || 'Buyer';
  const lastMsg = conv.last_message
    ? isDeletedPayload(conv.last_message) ? 'Message deleted'
      : isFileMsgPayload(conv.last_message) ? '📎 Attachment'
        : conv.last_message
    : 'No messages yet';
  const hasUnread = Number(conv.unread) > 0;

  return (
    <button type="button" onClick={onClick} className="sv-conv-row" style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '13px 16px', border: 'none', background: isActive ? 'var(--sv-accent-pale)' : 'transparent', borderLeft: `3px solid ${isActive ? 'var(--sv-accent)' : 'transparent'}`, cursor: 'pointer', transition: 'background .15s, border-color .15s', textAlign: 'left' }}>
      <Avatar name={name} avatarUrl={conv.buyer_avatar_url} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
          <p style={{ fontSize: 13.5, fontWeight: hasUnread ? 800 : 600, color: 'var(--sv-text)', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: 'var(--md-font-display)' }}>{name}</p>
          {hasUnread && <span style={{ background: 'var(--sv-accent)', color: '#fff', fontSize: 10, fontWeight: 800, borderRadius: 9999, padding: '1px 7px', flexShrink: 0, boxShadow: '0 0 0 3px var(--sv-accent-pale)' }}>{conv.unread}</span>}
        </div>
        <p style={{ fontSize: 12.5, color: 'var(--sv-muted)', margin: '2px 0 0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: hasUnread ? 600 : 400 }}>
          {conv.product_name && <span style={{ color: 'var(--sv-dim)', marginRight: 4 }}>[{conv.product_name}]</span>}
          {lastMsg}
        </p>
      </div>
    </button>
  );
}

/* ============================================================
   Main Component
   ============================================================ */
export default function SellerMessagesPage() {
  const { user } = useAuth();
  const { socket } = useSocket() ?? {};

  const [convs, setConvs] = useState([]);
  const [messages, setMessages] = useState([]);
  const [activeId, setActiveId] = useState('');
  const [draft, setDraft] = useState('');
  const [loadingConvs, setLoadingConvs] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef(null);
  const fileRef = useRef(null);

  /* Load conversations */
  useEffect(() => {
    let ignore = false;
    (async () => {
      try {
        setLoadingConvs(true);
        const d = await sellerAPI.listConversations();
        if (ignore) return;
        const list = d.conversations ?? [];
        setConvs(list);
        if (list.length) setActiveId(list[0].id);
      } catch (e) { if (!ignore) setError(e.message ?? 'Failed to load conversations.'); }
      finally { if (!ignore) setLoadingConvs(false); }
    })();
    return () => { ignore = true; };
  }, []);

  /* Load messages when active conversation changes */
  useEffect(() => {
    if (!activeId) return;
    let ignore = false;
    (async () => {
      try {
        setLoadingMsgs(true); setError('');
        const d = await sellerAPI.getConversationMessages(activeId);
        if (!ignore) setMessages(d.messages ?? []);
      } catch (e) { if (!ignore) setError(e.message ?? 'Failed to load messages.'); }
      finally { if (!ignore) setLoadingMsgs(false); }
    })();
    return () => { ignore = true; };
  }, [activeId]);

  /* Scroll to bottom on new messages */
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  /* Socket: live messages */
  useEffect(() => {
    if (!socket || !activeId) return;
    socketEvents.joinConversation(activeId);
    const onNew = (msg) => {
      if (msg.conversation_id === activeId || msg.conversationId === activeId) {
        setMessages((prev) => {
          if (prev.find((m) => m.id === msg.id)) return prev;
          return [...prev, msg];
        });
        setConversations((prev) => prev.map((c) => c.id === activeId ? { ...c, last_message: msg.content, last_at: msg.created_at, unread: 0 } : c));
      }
    };
    const onUpdated = (msg) => {
      if (msg.conversation_id === activeId || msg.conversationId === activeId) {
        setMessages((prev) => prev.map((m) => m.id === (msg.id || msg.messageId) ? { ...m, content: msg.content, edited_at: msg.editedAt, deleted_at: msg.deletedAt } : m));
      }
    };
    socket.on('message:received', onNew);
    socket.on('message:updated', onUpdated);
    socket.on('message:edited', onUpdated);
    socket.on('message:deleted', onUpdated);
    const onConnect = async () => {
      try {
        const [conversationData, messageData] = await Promise.all([
          sellerAPI.listConversations(),
          sellerAPI.getConversationMessages(activeId),
        ]);
        setConvs(conversationData.conversations ?? []);
        setMessages(messageData.messages ?? []);
      } catch (e) {
        setError(e.message ?? 'Failed to synchronize messages after reconnect.');
      }
    };
    socket.on('connect', onConnect);
    return () => {
      socketEvents.leaveConversation(activeId);
      socket.off('message:received', onNew);
      socket.off('message:updated', onUpdated);
      socket.off('message:edited', onUpdated);
      socket.off('message:deleted', onUpdated);
      socket.off('connect', onConnect);
    };
  }, [socket, activeId]);

  async function handleSend() {
    const content = draft.trim();
    if (!content || sending) return;
    try {
      setSending(true); setError('');
      const d = await sellerAPI.sendConversationMessage(activeId, content);
      setMessages((prev) => appendMessageOnce(prev, d.message));
      setConvs((prev) => prev.map((c) => c.id === activeId ? { ...c, last_message: content } : c));
      setDraft('');
    } catch (e) { setError(e.message ?? 'Failed to send message.'); }
    finally { setSending(false); }
  }

  async function handleFileUpload(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setUploading(true); setError('');
      const d = await sellerAPI.uploadConversationAttachment(activeId, file);
      const payload = JSON.stringify({ __tn_attachment: true, url: d.url, fileName: d.fileName, mimeType: d.mimeType, size: d.size, kind: d.kind });
      const d2 = await sellerAPI.sendConversationMessage(activeId, payload);
      setMessages((prev) => appendMessageOnce(prev, d2.message));
    } catch (e) { setError(e.message ?? 'Failed to upload file.'); }
    finally { setUploading(false); }
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
  }

  const activeConv = convs.find((c) => c.id === activeId);

  /* ── Styles ── */
  const panelCard = { background: 'var(--sv-bg-card)', border: '1px solid var(--sv-border)', borderRadius: 18, overflow: 'hidden', boxShadow: 'var(--md-shadow-card)', display: 'flex', flexDirection: 'column', transition: 'background .25s, border-color .25s' };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, paddingBottom: 32 }}>
      <div>
        <h1 className="seller-portal-page-title">Messages</h1>
        <p style={{ fontSize: 14, color: 'var(--sv-muted)', marginTop: 4 }}>Communicate directly with your buyers.</p>
      </div>

      {error && (
        <div style={{ padding: '11px 16px', borderRadius: 10, background: 'var(--status-danger-bg)', border: '1px solid var(--status-danger-border)', color: 'var(--status-danger)', fontSize: 13.5 }}>{error}</div>
      )}

      <div className="seller-messages-grid" style={{ display: 'grid', gridTemplateColumns: '300px 1fr', gap: 16, minHeight: '65vh' }}>
        {/* ── Left panel: conversation list ── */}
        <div style={{ ...panelCard }}>
          <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--sv-border-dim)', background: 'var(--sv-surface-soft)' }}>
            <p style={{ fontSize: 13, fontWeight: 800, color: 'var(--sv-text)', margin: 0, fontFamily: 'var(--md-font-display)', letterSpacing: '.01em' }}>Conversations</p>
          </div>
          <div style={{ flex: 1, overflowY: 'auto' }}>
            {loadingConvs ? (
              <div style={{ padding: 24, display: 'flex', justifyContent: 'center' }}>
                <i className="ti ti-loader-2" style={{ fontSize: 24, color: 'var(--sv-accent)', animation: 'spin 1s linear infinite' }} />
              </div>
            ) : convs.length === 0 ? (
              <div style={{ padding: '28px 16px', textAlign: 'center', fontSize: 13.5, color: 'var(--sv-muted)' }}>
                <i className="ti ti-message-2-off" style={{ fontSize: 26, display: 'block', marginBottom: 8, opacity: .6 }} />
                No buyer messages yet.
              </div>
            ) : (
              convs.map((conv) => (
                <ConvRow key={conv.id} conv={conv} isActive={activeId === conv.id} onClick={() => { setActiveId(conv.id); setError(''); }} />
              ))
            )}
          </div>
        </div>

        {/* ── Right panel: message thread ── */}
        <div style={{ ...panelCard }}>
          {/* Chat header */}
          <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--sv-border-dim)', background: 'var(--sv-surface-soft)', display: 'flex', alignItems: 'center', gap: 12, minHeight: 62 }}>
            {activeConv ? (
              <>
                <Avatar name={activeConv.buyer_name || 'Buyer'} avatarUrl={activeConv.buyer_avatar_url} size={34} />
                <div>
                  <p style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--sv-text)', margin: 0, fontFamily: 'var(--md-font-display)' }}>{activeConv.buyer_name || activeConv.buyer_email || 'Buyer'}</p>
                  {activeConv.product_name && <p style={{ fontSize: 12, color: 'var(--sv-muted)', margin: 0 }}>{activeConv.product_name}</p>}
                </div>
              </>
            ) : (
              <p style={{ fontSize: 13.5, color: 'var(--sv-dim)', margin: 0 }}>Select a conversation</p>
            )}
          </div>

          {/* Messages */}
          <div style={{ flex: 1, overflowY: 'auto', padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 16 }}>
            {!activeId ? (
              <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <div style={{ textAlign: 'center', color: 'var(--sv-dim)' }}>
                  <i className="ti ti-messages" style={{ fontSize: 36, marginBottom: 10, display: 'block', opacity: .7 }} />
                  <p style={{ fontSize: 14, margin: 0 }}>Pick a buyer conversation to start replying.</p>
                </div>
              </div>
            ) : loadingMsgs ? (
              <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <i className="ti ti-loader-2" style={{ fontSize: 28, color: 'var(--sv-accent)', animation: 'spin 1s linear infinite' }} />
              </div>
            ) : messages.length === 0 ? (
              <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--sv-dim)', fontSize: 13.5 }}>No messages yet. Say hello!</div>
            ) : (
              messages.map((msg) => {
                const isMine = msg.sender_id === user?.id || msg.sender_role === 'seller' || msg.senderRole === 'seller';
                return (
                  <div key={msg.id} className="sv-msg-in" style={{ display: 'flex', flexDirection: 'column', alignItems: isMine ? 'flex-end' : 'flex-start', gap: 4 }}>
                    {!isMine && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                        <Avatar name={msg.sender_name || 'Buyer'} avatarUrl={msg.sender_avatar_url} size={22} />
                        <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--sv-muted)' }}>{msg.sender_name || 'Buyer'}</span>
                      </div>
                    )}
                    <Bubble msg={msg} isMine={isMine} />
                  </div>
                );
              })
            )}
            <div ref={bottomRef} />
          </div>

          {/* Compose bar */}
          {activeId && (
            <div style={{ padding: '13px 16px', borderTop: '1px solid var(--sv-border-dim)', background: 'var(--sv-surface-soft)', display: 'flex', alignItems: 'flex-end', gap: 10 }}>
              <input
                ref={fileRef}
                type="file"
                style={{ display: 'none' }}
                onChange={handleFileUpload}
                accept="image/*,application/pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip"
              />
              <button
                type="button"
                title="Attach file"
                onClick={() => fileRef.current?.click()}
                disabled={uploading}
                className="sv-attach-btn"
                style={{ flexShrink: 0, width: 36, height: 36, borderRadius: 9, background: 'var(--sv-bg-card)', border: '1px solid var(--sv-border-dim)', color: 'var(--sv-muted)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'color .15s, border-color .15s' }}
              >
                {uploading
                  ? <i className="ti ti-loader-2" style={{ animation: 'spin 1s linear infinite', fontSize: 16 }} />
                  : <i className="ti ti-paperclip" style={{ fontSize: 16 }} />
                }
              </button>

              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Type your reply… (Enter to send)"
                rows={1}
                className="sv-composer-input"
                style={{ flex: 1, background: 'var(--sv-input-bg)', border: '1px solid var(--sv-input-border)', borderRadius: 12, padding: '10px 14px', fontSize: 13.5, color: 'var(--sv-input-text)', fontFamily: 'var(--md-font-body)', outline: 'none', resize: 'none', lineHeight: 1.5, maxHeight: 120, overflowY: 'auto', transition: 'border-color .18s, background .25s, box-shadow .18s' }}
              />

              <button
                type="button"
                onClick={handleSend}
                disabled={!draft.trim() || sending}
                className="sv-send-btn"
                style={{ flexShrink: 0, width: 38, height: 38, borderRadius: 10, background: !draft.trim() || sending ? 'var(--sv-bg-card)' : 'var(--sv-accent)', border: '1px solid var(--sv-border-dim)', color: !draft.trim() || sending ? 'var(--sv-dim)' : '#fff', cursor: !draft.trim() || sending ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'all .15s', boxShadow: !draft.trim() || sending ? 'none' : 'var(--md-shadow-btn-cyan)' }}
              >
                {sending
                  ? <i className="ti ti-loader-2" style={{ animation: 'spin 1s linear infinite', fontSize: 17 }} />
                  : <i className="ti ti-send-2" style={{ fontSize: 17 }} />
                }
              </button>
            </div>
          )}
        </div>
      </div>

      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes sv-fade-up { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: translateY(0); } }
        .sv-msg-in { animation: sv-fade-up .2s ease; }
        .sv-conv-row:hover { background: var(--sv-surface-soft); }
        .sv-bubble-hover:hover { transform: translateY(-1px); }
        .sv-attach-btn:hover:not(:disabled) { color: var(--sv-accent); border-color: var(--sv-border-bright); }
        .sv-send-btn:hover:not(:disabled) { filter: brightness(1.06); transform: translateY(-1px); }
        .sv-composer-input:focus { border-color: var(--sv-accent); box-shadow: 0 0 0 3px var(--sv-accent-pale); }
        @media (max-width: 768px) {
          .seller-messages-grid { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </div>
  );
}
