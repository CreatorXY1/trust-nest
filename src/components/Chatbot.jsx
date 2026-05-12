import React, { useState, useEffect, useRef, useCallback } from 'react';

// ─── Config ────────────────────────────────────────────────────────────────
const API_URL =
    import.meta.env.VITE_CHATBOT_API_URL;

const QUICK_CHIPS = [
    'How does escrow work?',
    'Track my order',
    'File a dispute',
    'Seller onboarding',
];

const INITIAL_MESSAGE = {
    text: "Hello! I'm the Trust-Nest assistant. I can help you with escrow, orders, disputes, and more.",
    sender: 'bot',
    time: new Date(),
};

// ─── Helpers ───────────────────────────────────────────────────────────────
function formatTime(date) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

// ─── Icons ─────────────────────────────────────────────────────────────────
function ShieldIcon({ size = 22, color = '#fff' }) {
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
            stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
            aria-hidden="true">
            <path d="M12 2L3 7v6c0 5.25 3.75 10.15 9 11.25C17.25 23.15 21 18.25 21 13V7L12 2z" />
            <path d="M9 12l2 2 4-4" />
        </svg>
    );
}

function SendIcon() {
    return (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none"
            stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"
            aria-hidden="true">
            <line x1="22" y1="2" x2="11" y2="13" />
            <polygon points="22 2 15 22 11 13 2 9 22 2" />
        </svg>
    );
}

function MinimizeIcon() {
    return (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
            <line x1="5" y1="12" x2="19" y2="12" />
        </svg>
    );
}

function CloseIcon() {
    return (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
        </svg>
    );
}

// ─── Typing indicator ──────────────────────────────────────────────────────
function TypingIndicator() {
    return (
        <div className="tn-msg tn-msg--bot">
            <div className="tn-bubble tn-bubble--bot tn-bubble--typing">
                <span className="tn-dot" style={{ '--i': 0 }} />
                <span className="tn-dot" style={{ '--i': 1 }} />
                <span className="tn-dot" style={{ '--i': 2 }} />
            </div>
        </div>
    );
}

// ─── Chat panel ────────────────────────────────────────────────────────────
function ChatPanel({ onClose }) {
    const [messages, setMessages] = useState([INITIAL_MESSAGE]);
    const [input, setInput] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [showChips, setShowChips] = useState(true);
    const [closing, setClosing] = useState(false);

    const endRef = useRef(null);
    const inputRef = useRef(null);

    useEffect(() => {
        endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages, isLoading]);

    useEffect(() => {
        inputRef.current?.focus();
    }, []);

    const handleClose = useCallback(() => {
        setClosing(true);
        setTimeout(onClose, 200);
    }, [onClose]);

    const send = useCallback(async (overrideText) => {
        const text = overrideText ?? input.trim();
        if (!text || isLoading) return;

        setInput('');
        setShowChips(false);
        setMessages(prev => [...prev, { text, sender: 'user', time: new Date() }]);
        setIsLoading(true);

        try {
            const res = await fetch(API_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ message: text }),
            });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.json();
            setMessages(prev => [...prev, { text: data.reply, sender: 'bot', time: new Date() }]);
        } catch (err) {
            console.error('[TrustNest Chatbot]', err);
            setMessages(prev => [
                ...prev,
                {
                    text: "I'm having trouble reaching the Trust-Nest server right now. Please try again shortly.",
                    sender: 'bot',
                    time: new Date(),
                },
            ]);
        } finally {
            setIsLoading(false);
        }
    }, [input, isLoading]);

    const handleKeyDown = useCallback((e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            send();
        }
    }, [send]);

    return (
        <div
            className={`tn-panel${closing ? ' tn-panel--closing' : ''}`}
            role="dialog"
            aria-modal="true"
            aria-label="Trust-Nest Support Chat"
        >
            {/* Header */}
            <div className="tn-header">
                <div className="tn-header__avatar">
                    <ShieldIcon size={20} color="#fff" />
                </div>
                <div className="tn-header__info">
                    <p className="tn-header__name">Trust-Nest Support</p>
                    <p className="tn-header__status">
                        <span className="tn-status-dot" aria-hidden="true" />
                        Online · Escrow specialist
                    </p>
                </div>
                <button className="tn-icon-btn" onClick={handleClose} aria-label="Minimize chat">
                    <MinimizeIcon />
                </button>
                <button className="tn-icon-btn" onClick={handleClose} aria-label="Close chat">
                    <CloseIcon />
                </button>
            </div>

            {/* Messages */}
            <div className="tn-messages" role="log" aria-live="polite" aria-label="Chat messages">
                {messages.map((m, i) => (
                    <div key={i} className={`tn-msg tn-msg--${m.sender}`}>
                        <div className={`tn-bubble tn-bubble--${m.sender}`}>{m.text}</div>
                        <time className="tn-time" dateTime={m.time.toISOString()}>{formatTime(m.time)}</time>
                    </div>
                ))}
                {isLoading && <TypingIndicator />}
                <div ref={endRef} aria-hidden="true" />
            </div>

            {/* Quick-reply chips */}
            {showChips && (
                <div className="tn-chips" role="group" aria-label="Quick questions">
                    {QUICK_CHIPS.map((chip, i) => (
                        <button
                            key={chip}
                            className="tn-chip"
                            style={{ '--chip-i': i }}
                            onClick={() => send(chip)}
                            disabled={isLoading}
                        >
                            {chip}
                        </button>
                    ))}
                </div>
            )}

            {/* Input bar */}
            <div className="tn-inputbar">
                <input
                    ref={inputRef}
                    type="text"
                    className="tn-input"
                    placeholder="Ask a question…"
                    value={input}
                    onChange={e => setInput(e.target.value)}
                    onKeyDown={handleKeyDown}
                    disabled={isLoading}
                    aria-label="Chat message"
                    maxLength={500}
                />
                <button
                    className="tn-send-btn"
                    onClick={() => send()}
                    disabled={isLoading || !input.trim()}
                    aria-label="Send message"
                >
                    <SendIcon />
                </button>
            </div>

            {/* Footer */}
            <p className="tn-footer">Secured by <strong>Trust-Nest</strong> escrow technology</p>
        </div>
    );
}

// ─── FAB (floating action button) ─────────────────────────────────────────
function ChatFAB({ onClick, unread }) {
    return (
        <button className="tn-fab" onClick={onClick} aria-label="Open Trust-Nest support chat">
            <span className="tn-fab__ring" aria-hidden="true" />
            <ShieldIcon size={26} color="#fff" />
            {unread > 0 && (
                <span className="tn-badge" aria-label={`${unread} unread message`}>{unread}</span>
            )}
        </button>
    );
}

// ─── Root component (exported) ─────────────────────────────────────────────
const Chatbot = () => {
    const [open, setOpen] = useState(false);
    const [unread, setUnread] = useState(1);

    const handleOpen = useCallback(() => {
        setOpen(true);
        setUnread(0);
    }, []);

    return (
        <>
            {/* Scoped styles — avoids polluting global CSS */}
            <style>{STYLES}</style>

            <div className="tn-root" aria-label="Trust-Nest chat widget">
                {open
                    ? <ChatPanel onClose={() => setOpen(false)} />
                    : <ChatFAB onClick={handleOpen} unread={unread} />
                }
            </div>
        </>
    );
};

export default Chatbot;

// ─── Scoped CSS (injected via <style> tag so no extra CSS file needed) ──────
const STYLES = /* css */ `
  /* Layout */
  .tn-root {
    position: fixed;
    bottom: 24px;
    right: 24px;
    z-index: 9999;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 14px;
    font-family: 'DM Sans', system-ui, sans-serif;
  }

  /* Animations */
  @keyframes tn-slide-up {
    from { opacity: 0; transform: translateY(16px) scale(0.97); }
    to   { opacity: 1; transform: translateY(0)    scale(1); }
  }
  @keyframes tn-slide-down {
    from { opacity: 1; transform: translateY(0)    scale(1); }
    to   { opacity: 0; transform: translateY(16px) scale(0.97); }
  }
  @keyframes tn-pulse-ring {
    0%   { transform: scale(1);    opacity: 0.7; }
    100% { transform: scale(1.55); opacity: 0; }
  }
  @keyframes tn-dot {
    0%, 80%, 100% { transform: translateY(0);   opacity: 0.4; }
    40%            { transform: translateY(-5px); opacity: 1; }
  }
  @keyframes tn-msg-in {
    from { opacity: 0; transform: translateY(8px); }
    to   { opacity: 1; transform: translateY(0); }
  }
  @keyframes tn-chip-in {
    from { opacity: 0; transform: translateY(4px); }
    to   { opacity: 1; transform: translateY(0); }
  }

  /* FAB */
  .tn-fab {
    position: relative;
    width: 56px;
    height: 56px;
    border-radius: 50%;
    background: linear-gradient(135deg, #ff9900 0%, #e68a00 100%);
    border: none;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow: 0 4px 20px rgba(255, 153, 0, 0.35);
    transition: transform 0.18s ease, box-shadow 0.18s ease;
  }
  .tn-fab:hover { transform: scale(1.07); box-shadow: 0 6px 28px rgba(255, 153, 0, 0.45); }
  .tn-fab:active { transform: scale(0.96); }

  .tn-fab__ring {
    position: absolute;
    inset: -5px;
    border-radius: 50%;
    border: 2px solid #ff9900;
    animation: tn-pulse-ring 2.4s ease-out infinite;
    pointer-events: none;
  }

  .tn-badge {
    position: absolute;
    top: -4px;
    right: -4px;
    background: #e84343;
    color: #fff;
    font-size: 10px;
    font-weight: 700;
    min-width: 18px;
    height: 18px;
    border-radius: 9px;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0 4px;
    border: 2px solid transparent;
  }

  /* Panel */
  .tn-panel {
    width: 360px;
    border-radius: 20px;
    overflow: hidden;
    box-shadow: 0 16px 48px rgba(0, 0, 0, 0.12), 0 2px 8px rgba(0, 0, 0, 0.08);
    display: flex;
    flex-direction: column;
    border: 1px solid #e3e6e6;
    animation: tn-slide-up 0.28s cubic-bezier(0.34, 1.56, 0.64, 1) both;
  }
  .tn-panel--closing { animation: tn-slide-down 0.2s ease-in both; }

  /* Header */
  .tn-header {
    background: linear-gradient(135deg, #ff9900 0%, #e68a00 100%);
    padding: 16px 18px;
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .tn-header__avatar {
    width: 38px;
    height: 38px;
    border-radius: 50%;
    background: rgba(255, 255, 255, 0.25);
    border: 1.5px solid rgba(255, 255, 255, 0.5);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .tn-header__info { flex: 1; }
  .tn-header__name { color: #fff; font-weight: 600; font-size: 14px; letter-spacing: 0.01em; }
  .tn-header__status {
    font-size: 12px;
    color: rgba(255, 255, 255, 0.55);
    display: flex;
    align-items: center;
    gap: 5px;
    margin-top: 2px;
  }
  .tn-status-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #4ade80;
    flex-shrink: 0;
  }
  .tn-icon-btn {
    background: rgba(255, 255, 255, 0.1);
    border: none;
    width: 30px;
    height: 30px;
    border-radius: 8px;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    color: rgba(255, 255, 255, 0.7);
    transition: background 0.15s, color 0.15s;
  }
  .tn-icon-btn:hover { background: rgba(255, 255, 255, 0.18); color: #fff; }

  /* Messages */
  .tn-messages {
    flex: 1;
    overflow-y: auto;
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    background: #f8f9fb;
    max-height: 340px;
    scroll-behavior: smooth;
  }
  .tn-messages::-webkit-scrollbar { width: 4px; }
  .tn-messages::-webkit-scrollbar-track { background: transparent; }
  .tn-messages::-webkit-scrollbar-thumb { background: #d0d5e0; border-radius: 4px; }

  .tn-msg { display: flex; flex-direction: column; animation: tn-msg-in 0.22s ease both; }
  .tn-msg--user { align-items: flex-end; }
  .tn-msg--bot  { align-items: flex-start; }

  .tn-bubble {
    padding: 10px 14px;
    border-radius: 18px;
    font-size: 13.5px;
    line-height: 1.5;
    max-width: 82%;
  }
  .tn-bubble--user {
    background: linear-gradient(135deg, #ff9900 0%, #e68a00 100%);
    color: #fff;
    border-bottom-right-radius: 5px;
  }
  .tn-bubble--bot {
    background: #fff;
    color: #0f1111;
    border: 1px solid #e8ebf2;
    border-bottom-left-radius: 5px;
  }
  .tn-bubble--typing {
    display: flex;
    align-items: center;
    gap: 5px;
    padding: 14px 16px;
  }

  .tn-dot {
    display: inline-block;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: #b0b8cc;
    animation: tn-dot 1.2s calc(var(--i) * 0.2s) infinite;
  }

  .tn-time { font-size: 10.5px; color: #a0a8bc; margin-top: 4px; padding: 0 4px; }

  /* Quick chips */
  .tn-chips {
    padding: 10px 16px 6px;
    background: #f8f9fb;
    display: flex;
    gap: 7px;
    flex-wrap: wrap;
  }
  .tn-chip {
    font-size: 12px;
    padding: 5px 11px;
    border-radius: 20px;
    border: 1px solid #ff9900;
    color: #b45309;
    background: rgba(255, 153, 0, 0.08);
    cursor: pointer;
    white-space: nowrap;
    transition: background 0.15s, border-color 0.15s, color 0.15s;
    font-weight: 500;
    font-family: inherit;
    animation: tn-chip-in 0.3s calc(var(--chip-i) * 0.06s) ease both;
  }
  .tn-chip:hover { background: rgba(255, 153, 0, 0.15); border-color: #e68a00; color: #92400e; }
  .tn-chip:disabled { opacity: 0.5; cursor: not-allowed; }

  /* Input bar */
  .tn-inputbar {
    padding: 12px 14px;
    background: #fff;
    border-top: 1px solid #edf0f7;
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .tn-input {
    flex: 1;
    border: 1.5px solid #e4e8f2;
    border-radius: 12px;
    padding: 9px 14px;
    font-size: 13.5px;
    outline: none;
    font-family: inherit;
    color: #0f1111;
    background: #f8f9fb;
    transition: border-color 0.18s, background 0.18s;
  }
  .tn-input:focus { border-color: #ff9900; background: #fff; }
  .tn-input::placeholder { color: #aab0c2; }
  .tn-input:disabled { opacity: 0.6; }

  .tn-send-btn {
    width: 38px;
    height: 38px;
    border-radius: 11px;
    background: linear-gradient(135deg, #ff9900 0%, #e68a00 100%);
    border: none;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    transition: opacity 0.18s, transform 0.15s;
  }
  .tn-send-btn:hover:not(:disabled) { opacity: 0.88; transform: scale(1.06); }
  .tn-send-btn:active:not(:disabled) { transform: scale(0.96); }
  .tn-send-btn:disabled { opacity: 0.38; cursor: not-allowed; }

  /* Footer */
  .tn-footer {
    padding: 8px 16px;
    background: #fff;
    border-top: 1px solid #edf0f7;
    text-align: center;
    font-size: 10.5px;
    color: #b0b8cc;
  }
  .tn-footer strong { color: #ff9900; font-weight: 600; }

  /* Responsive: shrink on narrow screens */
  @media (max-width: 400px) {
    .tn-root { bottom: 16px; right: 16px; }
    .tn-panel { width: calc(100vw - 32px); }
  }

  /* Dark mode */
  [data-theme="dark"] .tn-fab {
    box-shadow: 0 4px 20px rgba(255, 153, 0, 0.25);
  }
  [data-theme="dark"] .tn-fab:hover {
    box-shadow: 0 6px 28px rgba(255, 153, 0, 0.35);
  }
  [data-theme="dark"] .tn-panel {
    border-color: rgba(55, 71, 90, 0.5);
    box-shadow: 0 16px 48px rgba(0, 0, 0, 0.5), 0 2px 8px rgba(0, 0, 0, 0.3);
  }
  [data-theme="dark"] .tn-messages {
    background: #131921;
  }
  [data-theme="dark"] .tn-messages::-webkit-scrollbar-thumb {
    background: #37475a;
  }
  [data-theme="dark"] .tn-bubble--bot {
    background: #232f3e;
    color: #e3e6e6;
    border-color: rgba(55, 71, 90, 0.5);
  }
  [data-theme="dark"] .tn-dot { background: #7d8fa3; }
  [data-theme="dark"] .tn-time { color: #7d8fa3; }
  [data-theme="dark"] .tn-chips { background: #131921; }
  [data-theme="dark"] .tn-chip {
    border-color: rgba(255, 153, 0, 0.4);
    color: #ffad33;
    background: rgba(255, 153, 0, 0.1);
  }
  [data-theme="dark"] .tn-chip:hover {
    background: rgba(255, 153, 0, 0.2);
    border-color: #ff9900;
    color: #ffeacc;
  }
  [data-theme="dark"] .tn-inputbar {
    background: #1a1a2e;
    border-top-color: rgba(55, 71, 90, 0.4);
  }
  [data-theme="dark"] .tn-input {
    background: #232f3e;
    border-color: rgba(55, 71, 90, 0.5);
    color: #e3e6e6;
  }
  [data-theme="dark"] .tn-input:focus {
    border-color: #ff9900;
    background: #1a1a2e;
  }
  [data-theme="dark"] .tn-input::placeholder { color: #7d8fa3; }
  [data-theme="dark"] .tn-footer {
    background: #1a1a2e;
    border-top-color: rgba(55, 71, 90, 0.4);
    color: #7d8fa3;
  }
  [data-theme="dark"] .tn-footer strong { color: #ffad33; }
  [data-theme="dark"] .tn-badge { border-color: #131921; }
`;