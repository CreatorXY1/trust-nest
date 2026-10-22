import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { getPortalHome } from '../utils/authSession';
import kianaAvatarUrl from '../assets/kiana-avatar.ico';

// ─── Config ────────────────────────────────────────────────────────────────
const API_URL =
  import.meta.env.VITE_CHATBOT_API_URL || '/api/chatbot';

const FAQ_QUESTIONS = [
  'Where to login?',
  'Where to sign up?',
  'Where to buy products?',
  'Track my order',
  'How does escrow work?',
  'File a dispute',
  'Seller onboarding',
  'Where is my cart?',
  'How to checkout?',
  'How do refunds work?',
  'How to message a seller?',
  'How to update my profile?',
];
const INITIAL_QUICK_CHIPS = FAQ_QUESTIONS.slice(0, 4);

const INITIAL_MESSAGE = {
  text: "Hi, I'm Kiana, your Home Essential & Tools Portal Customer Assistant. I can help with products, login, sign-up, orders, escrow, payments, refunds, disputes, and seller onboarding.",
  sender: 'bot',
  time: new Date(),
};

// ─── Helpers ───────────────────────────────────────────────────────────────
function formatTime(date) {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

// ─── Icons ─────────────────────────────────────────────────────────────────
function KianaAvatar({ size = 30, className = '', alt = 'Kiana, Home Essential & Tools Portal Customer Assistant' }) {
  return (
    <img
      src={kianaAvatarUrl}
      alt={alt}
      width={size}
      height={size}
      className={`tn-avatar ${className}`.trim()}
      style={{
        display: 'block',
        objectFit: 'cover',
        borderRadius: '50%',
      }}
    />
  );
}

function UserAvatar() {
  return (
    <div className="tn-avatar tn-avatar--user" aria-hidden="true">
      U
    </div>
  );
}

const LINK_PATTERN = /(https?:\/\/[^\s]+|[\w.+-]+@[\w.-]+\.[a-z]{2,}|\/[A-Za-z0-9/_-]*(?:\?[^\s.,!?)]*)?)/gi;
const SELLER_ROUTES = new Set([
  '/seller/onboarding',
  '/seller/dashboard',
  '/seller/listings',
  '/seller/products',
  '/seller/orders',
  '/seller/messages',
  '/seller/profile',
  '/seller/feedback',
]);
const AUTH_REQUIRED_ROUTES = new Set([
  '/checkout',
  '/orders',
  '/disputes',
  '/messages',
  '/profile',
  '/feedback',
  ...SELLER_ROUTES,
]);

function getUserRole(user) {
  return String(user?.role ?? '').toLowerCase();
}

function isSellerUser(user) {
  const role = getUserRole(user);
  return role === 'seller' || role === 'admin';
}

function getAccountProfilePath(user) {
  return isSellerUser(user) ? '/seller/profile' : '/profile';
}

function getRoutePath(link) {
  try {
    return new URL(link, 'http://trustnest.local').pathname;
  } catch {
    return link;
  }
}

function getRoleAwareLink(part, { isAuthenticated = false, user = null } = {}) {
  const path = getRoutePath(part);

  if (!isAuthenticated) {
    if (AUTH_REQUIRED_ROUTES.has(path)) {
      return {
        href: SELLER_ROUTES.has(path) ? '/seller/login' : '/login',
        label: SELLER_ROUTES.has(path) ? 'seller login' : 'log in first',
      };
    }
    return { href: part, label: part };
  }

  if (path === '/login' || path === '/register') {
    return {
      href: getPortalHome(user),
      label: 'your Home Essential & Tools Portal account',
    };
  }

  if (path === '/seller/onboarding') {
    if (isSellerUser(user)) return { href: part, label: part };
    return {
      href: getAccountProfilePath(user),
      label: 'your buyer profile',
    };
  }

  if (SELLER_ROUTES.has(path) && !isSellerUser(user)) {
    return {
      href: getPortalHome(user),
      label: 'your buyer home',
    };
  }

  if (isSellerUser(user)) {
    if (path === '/orders') return { href: '/seller/orders', label: '/seller/orders' };
    if (path === '/messages') return { href: '/seller/messages', label: '/seller/messages' };
    if (path === '/profile') return { href: '/seller/profile', label: '/seller/profile' };
    if (path === '/feedback') return { href: '/seller/feedback', label: '/seller/feedback' };
  }

  return { href: part, label: part };
}

function includesAny(text, keywords) {
  const normalized = text.toLowerCase();
  return keywords.some((keyword) => normalized.includes(keyword));
}

function normalizeQuestion(text) {
  return String(text ?? '')
    .trim()
    .toLowerCase()
    .replace(/[?.!]+$/g, '');
}

function getFaqLocalReply(message, { isAuthenticated = false, user = null } = {}) {
  const question = normalizeQuestion(message);

  switch (question) {
    case 'where to login':
      return isAuthenticated
        ? `You are already signed in. You can continue from your Home Essential & Tools Portal account here: ${getPortalHome(user)}.`
        : 'Customer sign in: /login. Business seller sign in: /seller/login.';
    case 'where to sign up':
      return isAuthenticated
        ? `You are already signed in. You can continue from your Home Essential & Tools Portal account here: ${getPortalHome(user)}.`
        : 'Customer sign up: /register?type=buyer. Business seller sign up: /seller/register-guide.';
    case 'where to buy products':
      return 'You can browse and buy home essentials and tools here: /products. Open a product, review the seller details, then add it to your cart.';
    case 'track my order':
      if (!isAuthenticated) return 'Order tracking needs a signed-in Home Essential & Tools Portal account first. Please log in here: /login.';
      return isSellerUser(user)
        ? 'You can track buyer orders from your seller portal here: /seller/orders.'
        : 'You can track your purchases here: /orders. Open the order details and choose Track Order beside your recent purchase.';
    case 'how does escrow work':
      return "Home Essential & Tools Portal Escrow holds the buyer's payment securely until delivery is confirmed. Once the buyer confirms the order was received, funds are released to the seller.";
    case 'file a dispute':
      if (!isAuthenticated) return 'Disputes need a signed-in Home Essential & Tools Portal account first. Please log in here: /login.';
      return isSellerUser(user)
        ? 'Seller support issues can be sent from your seller feedback page here: /seller/feedback.'
        : 'You can file or review order disputes here: /disputes. Home Essential & Tools Portal escrow helps protect your payment while our team reviews the evidence fairly.';
    case 'seller onboarding':
      if (!isAuthenticated) return 'Seller onboarding requires a seller account. Create one here: /seller/register-guide, or log in to your seller account here: /seller/login.';
      return isSellerUser(user)
        ? 'You can continue seller onboarding here: /seller/onboarding. If your store is already active, open your seller dashboard here: /seller/dashboard.'
        : 'You are signed in as a buyer, so seller onboarding is not available for this account. You can manage your buyer profile here: /profile.';
    case 'where is my cart':
      return 'You can review your selected items here: /cart. From there, you can update quantities or continue to secure checkout.';
    case 'how to checkout':
      if (!isAuthenticated) return 'Checkout needs a signed-in Home Essential & Tools Portal buyer account first. Please log in here: /login.';
      return isSellerUser(user)
        ? 'Seller accounts use the seller portal for store operations. You can browse products here: /products.'
        : 'You can complete your order here: /checkout. Home Essential & Tools Portal escrow keeps your payment protected until delivery is confirmed.';
    case 'how do refunds work':
      return "Refunds are processed if a dispute is resolved in the buyer's favor or if a seller cancels an order before shipping. You can review related disputes here: /disputes.";
    case 'how to message a seller':
      if (!isAuthenticated) return 'Messaging needs a signed-in Home Essential & Tools Portal account first. Please log in here: /login.';
      return isSellerUser(user)
        ? 'You can open seller messages here: /seller/messages.'
        : 'You can open your Home Essential & Tools Portal messages here: /messages. Use it to ask sellers about delivery, product details, or order updates.';
    case 'how to update my profile':
      if (!isAuthenticated) return 'Profile updates need a signed-in Home Essential & Tools Portal account first. Please log in here: /login.';
      return isSellerUser(user)
        ? 'You can update your seller profile here: /seller/profile.'
        : 'You can update your account and profile details here: /profile.';
    default:
      return null;
  }
}

function getRoleAwareLocalReply(message, { isAuthenticated = false, user = null } = {}) {
  const sellerOnboardingIntent = includesAny(message, [
    'seller onboarding',
    'become a seller',
    'start selling',
    'sell products',
    'seller sign up',
    'seller signup',
  ]);
  const signupIntent = includesAny(message, [
    'where to sign up',
    'where to signup',
    'where to sign-up',
    'how to sign up',
    'how to signup',
    'how to sign-up',
    'register',
    'create account',
    'new account',
  ]);
  const restrictedBuyerIntent = includesAny(message, [
    'track my order',
    'track order',
    'order status',
    'my order',
    'orders',
    'file a dispute',
    'open dispute',
    'dispute page',
    'checkout',
    'message seller',
    'messages',
    'inbox',
    'update my profile',
    'profile',
  ]);

  if (sellerOnboardingIntent) {
    if (!isAuthenticated) {
      return 'Seller onboarding requires a seller account. Create one here: /seller/register-guide, or log in to your seller account here: /seller/login.';
    }
    if (isSellerUser(user)) {
      return 'You can continue seller onboarding here: /seller/onboarding. If your store is already active, open your seller dashboard here: /seller/dashboard.';
    }
    return 'You are signed in as a buyer, so seller onboarding is not available for this account. You can manage your buyer profile here: /profile.';
  }

  if (signupIntent && isAuthenticated) {
    return `You are already signed in. You can continue from your Home Essential & Tools Portal account here: ${getPortalHome(user)}.`;
  }

  if (restrictedBuyerIntent && !isAuthenticated) {
    return 'That page needs a signed-in Home Essential & Tools Portal account first. Please log in here: /login, then Kiana can point you to the right account page.';
  }

  return null;
}

function renderMessageText(text, { isAuthenticated = false, user = null } = {}) {
  return text.split(LINK_PATTERN).map((part, index) => {
    if (!part) return null;

    if (part.includes('@') && !part.startsWith('/')) {
      return (
        <a key={`${part}-${index}`} className="tn-chat-link" href={`mailto:${part}`}>
          {part}
        </a>
      );
    }

    if (part.startsWith('/')) {
      const { href, label } = getRoleAwareLink(part, { isAuthenticated, user });

      return (
        <Link key={`${part}-${index}`} className="tn-chat-link" to={href}>
          {label}
        </Link>
      );
    }

    if (/^https?:\/\//i.test(part)) {
      return (
        <a key={`${part}-${index}`} className="tn-chat-link" href={part} target="_blank" rel="noreferrer">
          {part}
        </a>
      );
    }

    return part;
  });
}

function getReplacementFaqIndex(startIndex, visibleChips, usedChipIndex) {
  const visibleAfterClick = visibleChips.filter((_, index) => index !== usedChipIndex);

  for (let offset = 0; offset < FAQ_QUESTIONS.length; offset += 1) {
    const candidateIndex = (startIndex + offset) % FAQ_QUESTIONS.length;
    const candidate = FAQ_QUESTIONS[candidateIndex];

    if (!visibleAfterClick.includes(candidate)) {
      return candidateIndex;
    }
  }

  return startIndex % FAQ_QUESTIONS.length;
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
      <div className="tn-msg__row">
        <KianaAvatar size={28} />
        <div className="tn-msg__content">
          <span className="tn-msg__name">Kiana</span>
          <div className="tn-bubble tn-bubble--bot tn-bubble--typing">
            <span className="tn-dot" style={{ '--i': 0 }} />
            <span className="tn-dot" style={{ '--i': 1 }} />
            <span className="tn-dot" style={{ '--i': 2 }} />
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Chat panel ────────────────────────────────────────────────────────────
function ChatPanel({ onClose }) {
  const { isAuthenticated, user } = useAuth();
  const [messages, setMessages] = useState([INITIAL_MESSAGE]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [faqState, setFaqState] = useState({
    visibleChips: INITIAL_QUICK_CHIPS,
    nextIndex: INITIAL_QUICK_CHIPS.length,
  });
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

  const rotateFaqChip = useCallback((chipIndex) => {
    if (typeof chipIndex !== 'number') return;

    setFaqState(prev => {
      const replacementIndex = getReplacementFaqIndex(prev.nextIndex, prev.visibleChips, chipIndex);
      const updated = [...prev.visibleChips];
      updated[chipIndex] = FAQ_QUESTIONS[replacementIndex];
      return {
        visibleChips: updated,
        nextIndex: (replacementIndex + 1) % FAQ_QUESTIONS.length,
      };
    });
  }, []);

  const send = useCallback(async (overrideText, chipIndex) => {
    const text = overrideText ?? input.trim();
    if (!text || isLoading) return;

    setInput('');
    rotateFaqChip(chipIndex);
    setMessages(prev => [...prev, { text, sender: 'user', time: new Date() }]);
    setIsLoading(true);

    try {
      const localReply =
        getFaqLocalReply(text, { isAuthenticated, user }) ||
        getRoleAwareLocalReply(text, { isAuthenticated, user });
      if (localReply) {
        setMessages(prev => [...prev, { text: localReply, sender: 'bot', time: new Date() }]);
        return;
      }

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
          text: "I'm having trouble reaching Home Essential & Tools Portal right now. Please try again shortly, or email support@trustnest.com.",
          sender: 'bot',
          time: new Date(),
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  }, [input, isAuthenticated, isLoading, rotateFaqChip, user]);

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
      aria-label="Kiana Customer Assistant Chat"
    >
      {/* Header */}
      <div className="tn-header">
        <div className="tn-header__avatar">
          <KianaAvatar size={34} />
        </div>
        <div className="tn-header__info">
          <p className="tn-header__name">Kiana</p>
          <p className="tn-chat-header__status">
            <span className="tn-status-dot" aria-hidden="true" />
            Online Customer Assistant
          </p>
        </div>
        <button className="tn-icon-btn" onClick={handleClose} aria-label="Close chat">
          <CloseIcon />
        </button>
      </div>

      {/* Messages */}
      <div className="tn-messages" role="log" aria-live="polite" aria-label="Chat messages">
        {messages.map((m, i) => (
          <div key={i} className={`tn-msg tn-msg--${m.sender}`}>
            <div className="tn-msg__row">
              {m.sender === 'bot' && <KianaAvatar size={28} />}
              <div className="tn-msg__content">
                <span className="tn-msg__name">{m.sender === 'bot' ? 'Kiana' : 'You'}</span>
                <div className={`tn-bubble tn-bubble--${m.sender}`}>
                  {renderMessageText(m.text, { isAuthenticated, user })}
                </div>
                <time className="tn-time" dateTime={m.time.toISOString()}>{formatTime(m.time)}</time>
              </div>
              {m.sender === 'user' && <UserAvatar />}
            </div>
          </div>
        ))}
        {isLoading && <TypingIndicator />}
        <div ref={endRef} aria-hidden="true" />
      </div>

      {/* Quick-reply chips */}
      <div className="tn-chips" role="group" aria-label="Quick questions">
        {faqState.visibleChips.map((chip, i) => (
          <button
            key={`${chip}-${i}`}
            className="tn-chip"
            style={{ '--chip-i': i }}
            onClick={() => send(chip, i)}
            disabled={isLoading}
          >
            {chip}
          </button>
        ))}
      </div>

      {/* Input bar */}
      <div className="tn-inputbar">
        <input
          ref={inputRef}
          type="text"
          className="tn-input"
          placeholder="Ask Kiana a question..."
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
      <p className="tn-footer">Secured by <strong>Home Essential & Tools Portal</strong> escrow technology</p>
    </div>
  );
}

// ─── FAB (floating action button) ─────────────────────────────────────────
function ChatFAB({ onClick, unread }) {
  return (
    <button className="tn-fab" onClick={onClick} aria-label="Open Kiana customer assistant chat">
      <span className="tn-fab__ring" aria-hidden="true" />
      <KianaAvatar size={46} alt="Open Kiana customer assistant chat" />
      {unread > 0 && (
        <span className="tn-chatbot-badge" aria-label={`${unread} unread message`}>{unread}</span>
      )}
    </button>
  );
}

// ─── Root component (exported) ─────────────────────────────────────────────
const Chatbot = ({ storeHubManager = false }) => {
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

      <div className={`tn-root${storeHubManager ? ' tn-root--storehub' : ''}`} aria-label="Kiana customer assistant chat widget">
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

  .tn-root--storehub {
    right: max(24px, env(safe-area-inset-right));
    bottom: max(24px, env(safe-area-inset-bottom));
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

  .tn-avatar {
    flex-shrink: 0;
    border-radius: 50%;
    border: 1px solid rgba(255, 255, 255, 0.72);
    background: #fff;
    box-shadow: 0 2px 8px rgba(15, 17, 17, 0.12);
  }
  .tn-avatar--user {
    width: 28px;
    height: 28px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: #232f3e;
    color: #fff;
    font-size: 11px;
    font-weight: 700;
    border-color: #37475a;
  }
  .tn-fab .tn-avatar {
    border: 2px solid #fff;
  }

  .tn-fab__ring {
    display: none;
  }

  .tn-chatbot-badge {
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

  .tn-root--storehub .tn-panel {
    max-height: calc(100dvh - 48px);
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
  .tn-chat-header__status {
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
  .tn-msg__row {
    width: 100%;
    display: flex;
    align-items: flex-end;
    gap: 8px;
  }
  .tn-msg--user .tn-msg__row { justify-content: flex-end; }
  .tn-msg__content {
    max-width: calc(100% - 40px);
    display: flex;
    flex-direction: column;
  }
  .tn-msg--bot .tn-msg__content { align-items: flex-start; }
  .tn-msg--user .tn-msg__content { align-items: flex-end; }
  .tn-msg__name {
    margin: 0 4px 3px;
    color: #697386;
    font-size: 10.5px;
    font-weight: 700;
  }

  .tn-bubble {
    padding: 10px 14px;
    border-radius: 18px;
    font-size: 13.5px;
    line-height: 1.5;
    max-width: 100%;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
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

  .tn-chat-link {
    color: #b45309;
    font-weight: 700;
    text-decoration: underline;
    text-underline-offset: 2px;
  }
  .tn-chat-link:hover { color: #92400e; }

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

  /* Constrained phone viewports. Use width and height rather than a device
     list so the same rules work in portrait, landscape, split-screen, and
     browser chrome with a reduced visual viewport. Large viewports keep the
     desktop panel width and spacing. */
  @media (max-width: 600px), (max-height: 600px) {
    .tn-root,
    .tn-root.tn-root--storehub {
      --tn-edge: clamp(8px, 3vw, 24px);
      right: max(var(--tn-edge), env(safe-area-inset-right));
      bottom: max(var(--tn-edge), env(safe-area-inset-bottom));
      gap: clamp(6px, 2vw, 10px);
    }

    .tn-root.tn-root--storehub .tn-fab {
      width: clamp(48px, 13vw, 56px);
      height: clamp(48px, 13vw, 56px);
    }

    .tn-root.tn-root--storehub {
      --tn-edge: clamp(10px, 2vw, 18px);
      right: max(var(--tn-edge), env(safe-area-inset-right));
      bottom: max(var(--tn-edge), env(safe-area-inset-bottom));
      z-index: 10050;
    }

    .tn-panel {
      width: min(360px, calc(100vw - var(--tn-edge) - var(--tn-edge)));
      max-height: calc(100vh - var(--tn-edge) - var(--tn-edge));
      max-height: calc(100dvh - var(--tn-edge) - var(--tn-edge));
      border-radius: clamp(14px, 4vw, 18px);
    }

    .tn-root.tn-root--storehub .tn-panel {
      max-height: calc(100vh - var(--tn-edge) - var(--tn-edge));
      max-height: calc(100dvh - var(--tn-edge) - var(--tn-edge));
    }

    .tn-header {
      padding: 9px 12px;
      gap: 8px;
      flex-shrink: 0;
    }

    .tn-header__avatar {
      width: 30px;
      height: 30px;
    }

    .tn-header__avatar .tn-avatar {
      width: 27px;
      height: 27px;
    }

    .tn-messages {
      min-height: 0;
      max-height: none;
      padding: 9px 11px;
      gap: 6px;
    }

    .tn-bubble {
      padding: 7px 10px;
      font-size: 12px;
      line-height: 1.4;
    }

    .tn-chips {
      padding: 6px 10px 4px;
      gap: 5px;
      flex-shrink: 0;
    }

    .tn-chip {
      padding: 4px 8px;
      font-size: 11px;
    }

    .tn-inputbar {
      padding: 7px 10px;
      gap: 7px;
      flex-shrink: 0;
    }

    .tn-input {
      padding: 7px 10px;
      font-size: 12px;
    }

    .tn-send-btn {
      width: 34px;
      height: 34px;
      border-radius: 9px;
    }

    .tn-footer {
      padding: 5px 10px;
      font-size: 9px;
      flex-shrink: 0;
    }
  }

  /* Keep the launcher above mobile browser controls on all constrained
     Manager Portal viewports, including portrait screens taller than 600px. */
  @media (max-width: 1024px) {
    .tn-root.tn-root--storehub {
      --tn-edge: clamp(28px, 5vh, 42px);
      right: max(14px, env(safe-area-inset-right));
      bottom: max(var(--tn-edge), env(safe-area-inset-bottom));
    }
  }

  @media (max-width: 1024px) and (orientation: landscape) {
    .tn-root.tn-root--storehub {
      --tn-edge: clamp(56px, 14vh, 72px);
      right: max(12px, env(safe-area-inset-right));
      bottom: max(var(--tn-edge), env(safe-area-inset-bottom));
    }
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
  [data-theme="dark"] .tn-msg__name { color: #9aa7ba; }
  [data-theme="dark"] .tn-avatar--user {
    background: #ff9900;
    color: #1a1a2e;
    border-color: #ffad33;
  }
  [data-theme="dark"] .tn-chat-link {
    color: #ffad33;
  }
  [data-theme="dark"] .tn-chat-link:hover { color: #ffeacc; }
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
  [data-theme="dark"] .tn-chatbot-badge { border-color: #131921; }
`;
