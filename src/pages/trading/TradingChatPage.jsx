import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, Link, useNavigate, useSearchParams } from 'react-router-dom';
import { tradingAPI } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { useCurrency } from '../../context/CurrencyContext';
import Avatar from '../../components/ui/Avatar';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Spinner from '../../components/ui/Spinner';
import TradeOfferCard from '../../components/trading/TradeOfferCard';
import TradeContractModal from '../../components/trading/TradeContractModal';

const CONDITION_OPTIONS = [
  { value: 'like_new', label: 'Like New' },
  { value: 'good', label: 'Good' },
  { value: 'fair', label: 'Fair' },
  { value: 'poor', label: 'Poor' },
];

const CONTRACT_LABELS = {
  A: 'Contract A',
  B: 'Contract B',
};

const PAYMENT_METHOD_OPTIONS = [
  { value: 'gcash', label: 'GCash' },
  { value: 'maya', label: 'Maya' },
  { value: 'credit', label: 'Credit' },
  { value: 'debit', label: 'Debit' },
  { value: 'paymongo', label: 'PayMongo' },
  { value: 'paypal', label: 'PayPal' },
  { value: 'visa', label: 'Visa' },
  { value: 'cod', label: 'COD' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'cash', label: 'Cash' },
  { value: 'online_escrow', label: 'Online Escrow' },
];

const FULFILLMENT_OPTIONS = [
  { value: 'deliver', label: 'Deliver' },
  { value: 'pickup', label: 'Pickup' },
  { value: 'meetup', label: 'Meetup' },
];

const STATUS_META = {
  pending: { label: 'Waiting for Contract Choices', color: 'gray' },
  contract_mismatch: { label: 'Contract Choices Do Not Match', color: 'red' },
  contract_signed: { label: 'Contract Signed', color: 'gold' },
  awaiting_branch_selection: { label: 'Waiting for Branch Selection', color: 'orange' },
  awaiting_payment_method: { label: 'Waiting for Buyer Payment Choice', color: 'blue' },
  awaiting_fulfillment: { label: 'Waiting for Delivery Match', color: 'purple' },
  agreement_completed: { label: 'Agreement Completed', color: 'green' },
  inspection_pending: { label: 'Inspection Pending', color: 'orange' },
  inspection_passed: { label: 'Inspection Passed', color: 'green' },
  inspection_failed: { label: 'Inspection Failed', color: 'red' },
  payment_held: { label: 'Payment Held', color: 'blue' },
  completed: { label: 'Completed', color: 'green' },
  disputed: { label: 'Disputed', color: 'red' },
  cancelled: { label: 'Cancelled', color: 'gray' },
};

function formatTime(dateStr) {
  if (!dateStr) return '';
  return new Date(dateStr).toLocaleTimeString('en-PH', { hour: '2-digit', minute: '2-digit' });
}

function formatDate(dateStr) {
  if (!dateStr) return '';
  return new Date(dateStr).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
}

function isSameDay(a, b) {
  const da = new Date(a);
  const db = new Date(b);
  return da.getFullYear() === db.getFullYear()
    && da.getMonth() === db.getMonth()
    && da.getDate() === db.getDate();
}

function displayPaymentMethod(value) {
  return PAYMENT_METHOD_OPTIONS.find((option) => option.value === value)?.label
    ?? String(value ?? '').replaceAll('_', ' ');
}

function displayFulfillment(value) {
  return FULFILLMENT_OPTIONS.find((option) => option.value === value)?.label
    ?? String(value ?? '').replaceAll('_', ' ');
}

function getAgreementStatusMeta(status) {
  return STATUS_META[status] ?? { label: status, color: 'gray' };
}

function getUserDisplayName(user) {
  return user?.name ?? user?.full_name ?? user?.email ?? 'Trader';
}

function getConversationPreview(content) {
  const raw = String(content ?? '').trim();
  if (!raw) return 'Conversation ready. Start the trader chat here.';
  if (raw.startsWith('[CONTRACT_PDF] ')) return 'Contract PDF shared';
  return raw
    .replace(/\[image\]\([^)]+\)/g, '[image]')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatConversationTimestamp(dateStr) {
  if (!dateStr) return 'Just opened';
  return new Date(dateStr).toLocaleString('en-PH', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function buildTradeOfferMessage(offer) {
  if (!offer?.id) return null;
  return {
    id: `offer-${offer.id}`,
    type: 'trade_offer',
    offer,
    created_at: offer.created_at,
    sender_id: offer.offered_by,
  };
}

function upsertTradeOfferMessage(messages, offer) {
  const nextOfferMessage = buildTradeOfferMessage(offer);
  if (!nextOfferMessage) return messages;

  const nextMessages = [...(messages ?? [])];
  const index = nextMessages.findIndex((message) => (
    message?.type === 'trade_offer' && message?.offer?.id === offer.id
  ));

  if (index >= 0) {
    nextMessages[index] = {
      ...nextMessages[index],
      ...nextOfferMessage,
      offer: {
        ...(nextMessages[index]?.offer ?? {}),
        ...offer,
      },
    };
  } else {
    nextMessages.push(nextOfferMessage);
  }

  nextMessages.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
  return nextMessages;
}

function AgreementActionChip({ active, disabled, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`px-3 py-2 rounded-lg border text-sm transition-colors ${
        active
          ? 'border-gold-400/60 bg-gold-400/10 text-gold-300'
          : 'border-navy-400/30 bg-navy-700 text-slate-muted hover:text-slate-text hover:border-navy-300/50'
      }`}
    >
      {children}
    </button>
  );
}

function InfoPill({ label, value }) {
  return (
    <div className="rounded-lg border border-navy-400/20 bg-navy-800/50 px-3 py-2">
      <p className="text-[11px] uppercase tracking-wide text-slate-muted">{label}</p>
      <p className="text-sm text-slate-text mt-1">{value ?? 'Pending'}</p>
    </div>
  );
}

function TradeOfferForm({ onSubmit, onCancel }) {
  const [form, setForm] = useState({
    offered_item_title: '',
    offered_item_condition: '',
    offered_item_description: '',
  });
  const [photoFiles, setPhotoFiles] = useState([]);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const photoInputRef = useRef(null);

  function setField(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({ ...prev, [field]: '' }));
  }

  function handlePhotoChange(event) {
    const files = Array.from(event.target.files ?? []);
    setPhotoFiles((prev) => [...prev, ...files].slice(0, 5));
    event.target.value = '';
  }

  function removePhoto(index) {
    setPhotoFiles((prev) => prev.filter((_, currentIndex) => currentIndex !== index));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const nextErrors = {};
    if (!form.offered_item_title.trim()) nextErrors.offered_item_title = 'Title is required.';
    if (!form.offered_item_condition) nextErrors.offered_item_condition = 'Condition is required.';
    if (!form.offered_item_description.trim()) nextErrors.offered_item_description = 'Description is required.';
    if (photoFiles.length === 0) nextErrors.photos = 'At least one photo is required.';
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    try {
      const uploadResult = await tradingAPI.uploadPostMedia(photoFiles);
      const imageUrls = uploadResult?.urls ?? uploadResult ?? [];
      await onSubmit({ ...form, offered_item_images: imageUrls });
    } catch (err) {
      setErrors({ submit: err?.message ?? 'Failed to submit offer.' });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4 rounded-xl bg-navy-700 border border-navy-400/30 p-4">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-slate-text">Submit Trade Offer</p>
        <button type="button" onClick={onCancel} className="text-xs text-slate-muted hover:text-slate-text">
          Cancel
        </button>
      </div>

      <div>
        <label className="block text-xs font-medium text-slate-muted mb-1">Item Title</label>
        <input
          type="text"
          value={form.offered_item_title}
          onChange={(event) => setField('offered_item_title', event.target.value)}
          placeholder="What are you offering?"
          className="w-full px-3 py-2 rounded-lg bg-navy-800 border border-navy-400/30 text-sm text-slate-text placeholder:text-slate-muted focus:outline-none focus:border-gold-400/60"
        />
        {errors.offered_item_title && <p className="text-xs text-red-400 mt-1">{errors.offered_item_title}</p>}
      </div>

      <div>
        <label className="block text-xs font-medium text-slate-muted mb-1">Condition</label>
        <select
          value={form.offered_item_condition}
          onChange={(event) => setField('offered_item_condition', event.target.value)}
          className="w-full px-3 py-2 rounded-lg bg-navy-800 border border-navy-400/30 text-sm text-slate-text focus:outline-none focus:border-gold-400/60"
        >
          <option value="">Select condition</option>
          {CONDITION_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
        {errors.offered_item_condition && <p className="text-xs text-red-400 mt-1">{errors.offered_item_condition}</p>}
      </div>

      <div>
        <label className="block text-xs font-medium text-slate-muted mb-1">Description</label>
        <textarea
          value={form.offered_item_description}
          onChange={(event) => setField('offered_item_description', event.target.value)}
          placeholder="Describe your item..."
          rows={3}
          className="w-full px-3 py-2 rounded-lg bg-navy-800 border border-navy-400/30 text-sm text-slate-text placeholder:text-slate-muted focus:outline-none focus:border-gold-400/60 resize-none"
        />
        {errors.offered_item_description && <p className="text-xs text-red-400 mt-1">{errors.offered_item_description}</p>}
      </div>

      <div>
        <label className="block text-xs font-medium text-slate-muted mb-1">Photos</label>
        <div className="flex gap-2 flex-wrap">
          {photoFiles.map((file, index) => (
            <div key={index} className="relative w-16 h-16 rounded-lg overflow-hidden bg-navy-800 group">
              <img src={URL.createObjectURL(file)} alt="" className="w-full h-full object-cover" />
              <button
                type="button"
                onClick={() => removePhoto(index)}
                className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-red-500 text-white text-xs flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
              >
                x
              </button>
            </div>
          ))}
          {photoFiles.length < 5 && (
            <button
              type="button"
              onClick={() => photoInputRef.current?.click()}
              className="w-16 h-16 rounded-lg border-2 border-dashed border-navy-400/40 hover:border-gold-400/50 flex items-center justify-center text-slate-muted hover:text-gold-400 transition-colors"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
              </svg>
            </button>
          )}
        </div>
        <input ref={photoInputRef} type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" onChange={handlePhotoChange} />
        {errors.photos && <p className="text-xs text-red-400 mt-1">{errors.photos}</p>}
      </div>

      {errors.submit && <p className="text-xs text-red-400">{errors.submit}</p>}
      <Button type="submit" fullWidth loading={submitting}>Submit Trade Offer</Button>
    </form>
  );
}

function TradeAgreementPanel({
  transaction,
  availableBranches,
  isBuyer,
  isSeller,
  loadingState,
  onOpenContract,
  onSelectBranch,
  onSelectPayment,
  onSelectFulfillment,
  onOpenOrders,
}) {
  const [branchId, setBranchId] = useState('');

  useEffect(() => {
    if (!availableBranches?.length) {
      setBranchId('');
      return;
    }
    setBranchId((prev) => prev || availableBranches[0]?.id || '');
  }, [availableBranches]);

  if (!transaction) {
    return (
      <div className="rounded-xl border border-navy-400/20 bg-navy-800/60 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-slate-text">Trader Contract</p>
            <p className="text-xs text-slate-muted mt-1">
              The contract button only appears in this trader conversation. Either side can start the contract choice here.
            </p>
          </div>
          <Button size="sm" variant="outline" onClick={onOpenContract}>
            Contract
          </Button>
        </div>
      </div>
    );
  }

  const statusMeta = getAgreementStatusMeta(transaction.status);
  const branch = transaction.inspection?.branch;
  const contractLocked = Boolean(transaction.contract_signed_at);
  const paymentLocked = Boolean(transaction.selected_payment_method);
  const fulfillmentLocked = Boolean(transaction.fulfillment_method && transaction.agreement_completed_at);
  const needsBranch = transaction.contract_type === 'B' && !branch;
  const needsPayment = contractLocked && !needsBranch && !paymentLocked;
  const canChooseFulfillment = paymentLocked && !fulfillmentLocked;
  const sellerReminder = isSeller && transaction.status === 'inspection_pending';

  return (
    <div className="rounded-xl border border-navy-400/20 bg-navy-800/60 p-4 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-sm font-semibold text-slate-text">Trader Agreement</p>
            <Badge color={statusMeta.color}>{statusMeta.label}</Badge>
          </div>
          <p className="text-xs text-slate-muted mt-1">
            Both traders must match on the contract and delivery option before the agreement is complete.
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          {!contractLocked && (
            <Button size="sm" variant="outline" onClick={onOpenContract} loading={loadingState.contract}>
              Contract
            </Button>
          )}
          {transaction.contract_pdf_url && (
            <a
              href={transaction.contract_pdf_url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center px-3 py-2 rounded-lg border border-gold-400/30 text-sm text-gold-300 hover:bg-gold-400/10 transition-colors"
            >
              Download PDF
            </a>
          )}
          {transaction.agreement_completed_at && (
            <Button size="sm" variant="secondary" onClick={onOpenOrders}>
              My Orders
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-3">
        <InfoPill label="Buyer Contract" value={transaction.buyer_contract_choice ? CONTRACT_LABELS[transaction.buyer_contract_choice] : 'Waiting'} />
        <InfoPill label="Seller Contract" value={transaction.seller_contract_choice ? CONTRACT_LABELS[transaction.seller_contract_choice] : 'Waiting'} />
        <InfoPill label="Signed Contract" value={transaction.contract_type ? CONTRACT_LABELS[transaction.contract_type] : 'Not signed'} />
      </div>

      {transaction.contract_mismatch && (
        <div className="rounded-xl border border-red-400/30 bg-red-400/10 p-3 text-sm text-red-300">
          The contract choices do not match yet. Both traders must choose the same contract before TrustNest will sign it.
        </div>
      )}

      {transaction.contract_type === 'B' && (
        <div className="rounded-xl border border-navy-400/20 bg-navy-900/50 p-4 space-y-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <p className="text-sm font-semibold text-slate-text">Inspection Branch</p>
              <p className="text-xs text-slate-muted mt-1">
                If both traders choose Contract B, the seller must choose a TrustNest business branch for inspection.
              </p>
            </div>
            {branch && <Badge color="blue">{branch.name}</Badge>}
          </div>

          {branch ? (
            <div className="grid gap-2 sm:grid-cols-2">
              <InfoPill label="Branch" value={branch.name} />
              <InfoPill label="Location" value={branch.address || branch.city} />
            </div>
          ) : isSeller && availableBranches.length > 0 ? (
            <div className="space-y-3">
              <select
                value={branchId}
                onChange={(event) => setBranchId(event.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-navy-800 border border-navy-400/30 text-sm text-slate-text focus:outline-none focus:border-gold-400/60"
              >
                <option value="">Choose a branch</option>
                {availableBranches.map((branchOption) => (
                  <option key={branchOption.id} value={branchOption.id}>
                    {branchOption.name}{branchOption.city ? ` - ${branchOption.city}` : ''}
                  </option>
                ))}
              </select>
              <Button
                size="sm"
                onClick={() => onSelectBranch(branchId)}
                disabled={!branchId}
                loading={loadingState.branch}
              >
                Confirm Branch
              </Button>
            </div>
          ) : isSeller ? (
            <p className="text-sm text-slate-muted">
              No reusable TrustNest business branches are available yet for this item. Add a branch later and the seller can continue with Contract B.
            </p>
          ) : (
            <p className="text-sm text-slate-muted">Waiting for the seller to choose an inspection branch.</p>
          )}
        </div>
      )}

      <div className="rounded-xl border border-navy-400/20 bg-navy-900/50 p-4 space-y-3">
        <div>
          <p className="text-sm font-semibold text-slate-text">Payment Method</p>
          <p className="text-xs text-slate-muted mt-1">
            The buyer chooses the payment method after the contract is signed.
          </p>
        </div>

        {transaction.selected_payment_method ? (
          <InfoPill label="Chosen Payment" value={displayPaymentMethod(transaction.selected_payment_method)} />
        ) : isBuyer && needsPayment ? (
          <div className="flex gap-2 flex-wrap">
            {PAYMENT_METHOD_OPTIONS.map((option) => (
              <AgreementActionChip
                key={option.value}
                onClick={() => onSelectPayment(option.value)}
                active={loadingState.paymentMethod === option.value}
                disabled={Boolean(loadingState.paymentMethod)}
              >
                {option.label}
              </AgreementActionChip>
            ))}
          </div>
        ) : (
          <p className="text-sm text-slate-muted">
            {needsBranch ? 'The inspection branch must be chosen first.' : 'Waiting for the buyer to choose a payment method.'}
          </p>
        )}
      </div>

      <div className="rounded-xl border border-navy-400/20 bg-navy-900/50 p-4 space-y-3">
        <div>
          <p className="text-sm font-semibold text-slate-text">Delivery Decision</p>
          <p className="text-xs text-slate-muted mt-1">
            Both traders must choose the same option: deliver, pickup, or meetup.
          </p>
        </div>

        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <InfoPill label="Buyer Choice" value={transaction.buyer_fulfillment_choice ? displayFulfillment(transaction.buyer_fulfillment_choice) : 'Waiting'} />
          <InfoPill label="Seller Choice" value={transaction.seller_fulfillment_choice ? displayFulfillment(transaction.seller_fulfillment_choice) : 'Waiting'} />
          <InfoPill label="Agreed Option" value={transaction.fulfillment_method ? displayFulfillment(transaction.fulfillment_method) : 'Not agreed'} />
        </div>

        {canChooseFulfillment ? (
          <div className="flex gap-2 flex-wrap">
            {FULFILLMENT_OPTIONS.map((option) => (
              <AgreementActionChip
                key={option.value}
                onClick={() => onSelectFulfillment(option.value)}
                active={loadingState.fulfillmentMethod === option.value}
                disabled={Boolean(loadingState.fulfillmentMethod)}
              >
                {option.label}
              </AgreementActionChip>
            ))}
          </div>
        ) : (
          <p className="text-sm text-slate-muted">
            {paymentLocked ? 'Waiting for the remaining trader choice.' : 'The payment step must be finished before delivery can be chosen.'}
          </p>
        )}
      </div>

      {transaction.agreement_completed_at && (
        <div className="rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-3 text-sm text-emerald-300">
          The trader agreement is complete. The buyer can now track the item in My Orders.
        </div>
      )}

      {sellerReminder && (
        <div className="rounded-xl border border-orange-400/30 bg-orange-400/10 p-3 text-sm text-orange-300">
          TrustNest reminder: you have 5 days to bring the item to {branch?.name ?? 'the selected branch'} for inspection.
        </div>
      )}

      {transaction.inspection?.status === 'failed' && (
        <div className="rounded-xl border border-red-400/30 bg-red-400/10 p-3 text-sm text-red-300">
          The inspection reported a bad item condition. TrustNest marked this agreement as not safe to proceed.
        </div>
      )}

      {transaction.inspection?.status === 'passed' && (
        <div className="rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-3 text-sm text-emerald-300">
          The inspection result is good. The item can proceed according to the agreed handover method.
        </div>
      )}
    </div>
  );
}

export default function TradingChatPage() {
  const { conversationId: routeConversationId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { socket } = useSocket() ?? {};
  const { formatRaw } = useCurrency();
  const [searchParams, setSearchParams] = useSearchParams();

  const queryConversationId = searchParams.get('conversation') ?? '';
  const [activeConversationId, setActiveConversationId] = useState(queryConversationId);
  const [conversations, setConversations] = useState([]);
  const [loadingConversations, setLoadingConversations] = useState(true);
  const [conversationError, setConversationError] = useState('');
  const [chatData, setChatData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [messageText, setMessageText] = useState('');
  const [attachments, setAttachments] = useState([]);
  const [sending, setSending] = useState(false);
  const [showOfferForm, setShowOfferForm] = useState(false);
  const [contractOpen, setContractOpen] = useState(false);
  const [contractData, setContractData] = useState(null);
  const [notification, setNotification] = useState(null);
  const [isMobile, setIsMobile] = useState(() => (
    typeof window !== 'undefined' ? window.innerWidth < 1024 : false
  ));
  const [loadingState, setLoadingState] = useState({
    contract: false,
    branch: false,
    paymentMethod: '',
    fulfillmentMethod: '',
  });

  const attachInputRef = useRef(null);
  const messagesEndRef = useRef(null);

  const selectedConversation = conversations.find((item) => item.id === activeConversationId) ?? null;
  const showConversationList = !isMobile || !activeConversationId;
  const showChatPanel = !isMobile || Boolean(activeConversationId);

  const applyConversationQuery = useCallback((nextConversationId) => {
    const params = new URLSearchParams(searchParams);
    if (nextConversationId) params.set('conversation', nextConversationId);
    else params.delete('conversation');
    setSearchParams(params, { replace: true });
    setActiveConversationId(nextConversationId);
  }, [searchParams, setSearchParams]);

  const updateConversationPreview = useCallback((conversationId, content, createdAt) => {
    setConversations((prev) => prev.map((item) => (
      item.id === conversationId
        ? {
          ...item,
          last_message: content ?? item.last_message,
          last_at: createdAt ?? item.last_at ?? new Date().toISOString(),
          unread: 0,
        }
        : item
    )));
  }, []);

  const refreshConversations = useCallback(async () => {
    const data = await tradingAPI.listConversations();
    const nextConversations = data?.conversations ?? [];
    setConversations(nextConversations);
    return nextConversations;
  }, []);

  const fetchChat = useCallback(async (targetConversationId) => {
    if (!targetConversationId) {
      setChatData(null);
      setLoading(false);
      setError('');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const data = await tradingAPI.getChatMessages(targetConversationId);
      setChatData(data);
      setConversations((prev) => prev.map((item) => (
        item.id === targetConversationId ? { ...item, unread: 0 } : item
      )));
    } catch (err) {
      setChatData(null);
      setError(err?.message ?? 'Failed to load chat.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!routeConversationId) return;
    navigate(`/messages?conversation=${encodeURIComponent(routeConversationId)}`, { replace: true });
  }, [navigate, routeConversationId]);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 1024);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (routeConversationId) return;
    setActiveConversationId(queryConversationId);
  }, [queryConversationId, routeConversationId]);

  useEffect(() => {
    if (routeConversationId) return undefined;
    let ignore = false;

    async function loadConversations() {
      try {
        setLoadingConversations(true);
        setConversationError('');
        const nextConversations = await refreshConversations();
        if (ignore) return;

        const queryId = searchParams.get('conversation') ?? '';
        const hasQueryConversation = queryId && nextConversations.some((item) => item.id === queryId);

        if (queryId && !hasQueryConversation) {
          const fallbackId = !isMobile ? nextConversations[0]?.id ?? '' : '';
          applyConversationQuery(fallbackId);
          return;
        }

        if (!queryId && !isMobile && nextConversations[0]?.id) {
          applyConversationQuery(nextConversations[0].id);
        }
      } catch (err) {
        if (!ignore) setConversationError(err?.message ?? 'Failed to load trader conversations.');
      } finally {
        if (!ignore) setLoadingConversations(false);
      }
    }

    loadConversations();
    const interval = window.setInterval(() => {
      refreshConversations().catch(() => {});
    }, 15000);

    return () => {
      ignore = true;
      window.clearInterval(interval);
    };
  }, [applyConversationQuery, isMobile, refreshConversations, routeConversationId, searchParams]);

  useEffect(() => {
    fetchChat(activeConversationId);
    setMessageText('');
    setAttachments([]);
    setShowOfferForm(false);
  }, [activeConversationId, fetchChat]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatData?.messages?.length, activeConversationId]);

  useEffect(() => {
    if (!notification) return undefined;
    const timeout = window.setTimeout(() => setNotification(null), 4000);
    return () => window.clearTimeout(timeout);
  }, [notification]);

  const applyAgreementPayload = useCallback((payload) => {
    setChatData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        transaction: payload?.transaction ?? prev.transaction,
        available_branches: payload?.available_branches ?? prev.available_branches ?? [],
      };
    });
    if (payload?.message) setNotification(payload.message);
  }, []);

  useEffect(() => {
    if (!socket || !activeConversationId) return undefined;

    socket.emit('trading:join_chat', activeConversationId);

    const handleMessageNew = (message) => {
      setChatData((prev) => {
        if (!prev) return prev;
        const exists = prev.messages?.some((currentMessage) => currentMessage.id === message.id);
        if (exists) return prev;
        return { ...prev, messages: [...(prev.messages ?? []), message] };
      });
      updateConversationPreview(activeConversationId, message?.content, message?.created_at);
    };

    const handleOfferReceived = (payload) => {
      if (payload?.conversation_id && payload.conversation_id !== activeConversationId) return;
      const receivedOffer = payload?.offer ?? payload;
      const isOwnOffer = String(receivedOffer?.offered_by ?? '') === String(user?.id ?? '');
      setChatData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          messages: upsertTradeOfferMessage(prev.messages, receivedOffer),
        };
      });
      updateConversationPreview(
        activeConversationId,
        `Trade offer: ${receivedOffer?.offered_item_title ?? 'Offer sent'}`,
        receivedOffer?.created_at,
      );
      setNotification(isOwnOffer ? 'Trade offer sent.' : 'New trade offer received.');
    };

    const handleOfferAccepted = (payload) => {
      if (payload?.conversation_id && payload.conversation_id !== activeConversationId) return;
      const updatedOffer = payload?.offer ?? payload;
      setChatData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          messages: upsertTradeOfferMessage(prev.messages, updatedOffer),
        };
      });
      updateConversationPreview(
        activeConversationId,
        `Trade offer accepted: ${updatedOffer?.offered_item_title ?? 'Offer accepted'}`,
        updatedOffer?.updated_at ?? updatedOffer?.created_at,
      );
      setNotification('Trade offer accepted. The contract can now be chosen in this chat.');
    };

    const handleOfferDeclined = (payload) => {
      if (payload?.conversation_id && payload.conversation_id !== activeConversationId) return;
      const updatedOffer = payload?.offer ?? payload;
      setChatData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          messages: upsertTradeOfferMessage(prev.messages, updatedOffer),
        };
      });
      updateConversationPreview(
        activeConversationId,
        `Trade offer declined: ${updatedOffer?.offered_item_title ?? 'Offer declined'}`,
        updatedOffer?.updated_at ?? updatedOffer?.created_at,
      );
      setNotification('Trade offer was declined.');
    };

    const handleTransactionUpdated = (payload) => applyAgreementPayload(payload);
    const handlePaymentReleased = () => setNotification('Payment has been released to the seller.');
    const handlePaymentHeld = () => setNotification('Payment is now held in escrow.');

    socket.on('trading:message_new', handleMessageNew);
    socket.on('trading:offer_received', handleOfferReceived);
    socket.on('trading:offer_accepted', handleOfferAccepted);
    socket.on('trading:offer_declined', handleOfferDeclined);
    socket.on('trading:transaction_updated', handleTransactionUpdated);
    socket.on('trading:payment_released', handlePaymentReleased);
    socket.on('trading:payment_held', handlePaymentHeld);

    return () => {
      socket.emit('trading:leave_chat', activeConversationId);
      socket.off('trading:message_new', handleMessageNew);
      socket.off('trading:offer_received', handleOfferReceived);
      socket.off('trading:offer_accepted', handleOfferAccepted);
      socket.off('trading:offer_declined', handleOfferDeclined);
      socket.off('trading:transaction_updated', handleTransactionUpdated);
      socket.off('trading:payment_released', handlePaymentReleased);
      socket.off('trading:payment_held', handlePaymentHeld);
    };
  }, [activeConversationId, applyAgreementPayload, socket, updateConversationPreview, user]);

  function openContractModal() {
    const post = chatData?.post;
    const conversation = chatData?.conversation;
    const transaction = chatData?.transaction;
    setContractData({
      seller: {
        full_name: transaction?.seller?.name ?? conversation?.seller_name ?? 'Trader Seller',
      },
      buyer: {
        full_name: transaction?.buyer?.name ?? conversation?.buyer_name ?? 'Trader Buyer',
      },
      item: {
        title: transaction?.item?.title ?? post?.title,
        price: transaction?.item?.price ?? post?.price,
        payment_method: post?.payment_method,
      },
      transaction_date: new Date().toLocaleDateString('en-PH'),
    });
    setContractOpen(true);
  }

  async function handleSendMessage(event) {
    event.preventDefault();
    if (!activeConversationId || (!messageText.trim() && attachments.length === 0)) return;

    setSending(true);
    try {
      let content = messageText.trim();
      if (attachments.length > 0) {
        const uploadResult = await tradingAPI.uploadPostMedia(attachments);
        const urls = uploadResult?.urls ?? uploadResult ?? [];
        const urlList = urls.map((url) => `[image](${url})`).join(' ');
        content = content ? `${content}\n${urlList}` : urlList;
      }

      const result = await tradingAPI.sendChatMessage(activeConversationId, content);
      const newMessage = result?.message ?? result;
      setChatData((prev) => {
        if (!prev) return prev;
        const exists = prev.messages?.some((message) => message.id === newMessage?.id);
        if (exists) return prev;
        return { ...prev, messages: [...(prev.messages ?? []), newMessage] };
      });
      updateConversationPreview(activeConversationId, newMessage?.content, newMessage?.created_at);
      setMessageText('');
      setAttachments([]);
    } catch (err) {
      setNotification(err?.message ?? 'Failed to send message.');
    } finally {
      setSending(false);
    }
  }

  async function handleSubmitOffer(offerData) {
    if (!activeConversationId) return;
    const result = await tradingAPI.submitTradeOffer(activeConversationId, offerData);
    const submittedOffer = result?.offer ?? result;
    setChatData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        messages: upsertTradeOfferMessage(prev.messages, submittedOffer),
      };
    });
    updateConversationPreview(
      activeConversationId,
      `Trade offer: ${submittedOffer?.offered_item_title ?? 'Offer sent'}`,
      submittedOffer?.created_at,
    );
    setShowOfferForm(false);
    setNotification('Trade offer sent.');
    await refreshConversations().catch(() => {});
  }

  async function handleAcceptOffer(offerId) {
    if (!activeConversationId) return;
    const result = await tradingAPI.respondToOffer(activeConversationId, offerId, true);
    const updatedOffer = result?.offer ?? result;
    setChatData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        messages: upsertTradeOfferMessage(prev.messages, updatedOffer),
      };
    });
    updateConversationPreview(
      activeConversationId,
      `Trade offer accepted: ${updatedOffer?.offered_item_title ?? 'Offer accepted'}`,
      updatedOffer?.updated_at ?? updatedOffer?.created_at,
    );
    setNotification('Trade offer accepted. The contract can now be chosen in this chat.');
  }

  async function handleDeclineOffer(offerId) {
    if (!activeConversationId) return;
    const result = await tradingAPI.respondToOffer(activeConversationId, offerId, false);
    const updatedOffer = result?.offer ?? result;
    setChatData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        messages: upsertTradeOfferMessage(prev.messages, updatedOffer),
      };
    });
    updateConversationPreview(
      activeConversationId,
      `Trade offer declined: ${updatedOffer?.offered_item_title ?? 'Offer declined'}`,
      updatedOffer?.updated_at ?? updatedOffer?.created_at,
    );
    setNotification('Trade offer was declined.');
  }

  async function handleContractAgree({ contract_type: contractType }) {
    if (!activeConversationId) return;
    setLoadingState((prev) => ({ ...prev, contract: true }));
    try {
      const payload = await tradingAPI.selectContract(activeConversationId, contractType);
      applyAgreementPayload(payload);
      setContractOpen(false);
    } finally {
      setLoadingState((prev) => ({ ...prev, contract: false }));
    }
  }

  async function handleSelectBranch(branchId) {
    if (!activeConversationId || !branchId) return;
    setLoadingState((prev) => ({ ...prev, branch: true }));
    try {
      const payload = await tradingAPI.selectInspectionBranch(activeConversationId, branchId);
      applyAgreementPayload(payload);
    } catch (err) {
      setNotification(err?.message ?? 'Failed to save the inspection branch.');
    } finally {
      setLoadingState((prev) => ({ ...prev, branch: false }));
    }
  }

  async function handleSelectPayment(paymentMethod) {
    if (!activeConversationId) return;
    setLoadingState((prev) => ({ ...prev, paymentMethod }));
    try {
      const payload = await tradingAPI.selectPaymentMethod(activeConversationId, paymentMethod);
      applyAgreementPayload(payload);
    } catch (err) {
      setNotification(err?.message ?? 'Failed to save the payment method.');
    } finally {
      setLoadingState((prev) => ({ ...prev, paymentMethod: '' }));
    }
  }

  async function handleSelectFulfillment(fulfillmentMethod) {
    if (!activeConversationId) return;
    setLoadingState((prev) => ({ ...prev, fulfillmentMethod }));
    try {
      const payload = await tradingAPI.selectFulfillmentMethod(activeConversationId, fulfillmentMethod);
      applyAgreementPayload(payload);
    } catch (err) {
      setNotification(err?.message ?? 'Failed to save the delivery option.');
    } finally {
      setLoadingState((prev) => ({ ...prev, fulfillmentMethod: '' }));
    }
  }

  function handleAttachmentChange(event) {
    const files = Array.from(event.target.files ?? []);
    setAttachments((prev) => [...prev, ...files].slice(0, 5));
    event.target.value = '';
  }

  function handleBackToConversations() {
    applyConversationQuery('');
    setChatData(null);
    setError('');
  }

  if (routeConversationId) {
    return null;
  }

  const post = chatData?.post;
  const messages = chatData?.messages ?? [];
  const conversation = chatData?.conversation;
  const transaction = chatData?.transaction ?? null;
  const availableBranches = chatData?.available_branches ?? [];
  const isSeller = user?.id === (post?.seller_id ?? conversation?.seller_id ?? transaction?.seller_id);
  const isBuyer = Boolean(activeConversationId) && !isSeller;

  return (
    <div className="pb-6">
      {notification && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-navy-700 border border-gold-400/40 text-sm text-slate-text shadow-lg animate-fade-in">
          {notification}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)] min-h-[72vh]">
        {showConversationList && (
          <aside className="glass rounded-2xl border border-navy-400/20 overflow-hidden min-h-[72vh]">
            <div className="px-4 py-4 border-b border-navy-400/20">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h1 className="text-xl font-display font-semibold text-slate-text">Messages</h1>
                  <p className="text-xs text-slate-dim mt-1">Trader chats now live here for both buyer and seller.</p>
                </div>
                <Link to="/trading" className="text-xs text-gold-300 hover:text-gold-200">
                  Trading Market
                </Link>
              </div>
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
              <div className="p-4 text-sm text-slate-muted">
                No trader conversations yet. Open a listing and start a chat to see it here.
              </div>
            ) : (
              <div className="max-h-[calc(100vh-13rem)] overflow-y-auto">
                {conversations.map((item) => {
                  const isActive = item.id === activeConversationId;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => applyConversationQuery(item.id)}
                      className={`w-full text-left px-4 py-3 border-b border-navy-400/10 transition-colors ${
                        isActive ? 'bg-gold-400/10' : 'hover:bg-navy-500/50'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <Avatar
                          src={item.counterpart_avatar_url}
                          alt={item.counterpart_name || 'Trader'}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-medium text-slate-text truncate">
                              {item.counterpart_name || 'Trader'}
                            </p>
                            {item.unread ? <Badge color="gold">{item.unread}</Badge> : null}
                          </div>
                          <p className="text-xs text-slate-muted truncate">{item.post_title || 'Trading item'}</p>
                          <p className="text-xs text-slate-dim truncate mt-1">{getConversationPreview(item.last_message)}</p>
                          <p className="text-[11px] text-slate-dim mt-1">
                            {formatConversationTimestamp(item.last_at || item.updated_at)}
                          </p>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </aside>
        )}

        {showChatPanel && (
          <section className="glass rounded-2xl border border-navy-400/20 overflow-hidden min-h-[72vh] flex flex-col">
            {!activeConversationId ? (
              <div className="flex-1 flex items-center justify-center p-8 text-center text-slate-muted">
                Select a trader conversation to continue the agreement and messaging flow.
              </div>
            ) : loading ? (
              <div className="flex-1 flex items-center justify-center">
                <Spinner />
              </div>
            ) : error ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
                <p className="text-red-400 text-sm">{error}</p>
                <div className="mt-4 flex gap-2">
                  <Button variant="secondary" size="sm" onClick={() => fetchChat(activeConversationId)}>
                    Retry
                  </Button>
                  {isMobile ? (
                    <Button variant="outline" size="sm" onClick={handleBackToConversations}>
                      Back
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : (
              <>
                <header className="px-4 py-4 border-b border-navy-400/20">
                  {isMobile ? (
                    <button
                      type="button"
                      onClick={handleBackToConversations}
                      className="inline-flex items-center gap-2 text-xs text-gold-300 hover:text-gold-200 mb-3"
                    >
                      Back to Conversations
                    </button>
                  ) : null}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-lg font-display font-semibold text-slate-text truncate">
                        {selectedConversation?.counterpart_name || conversation?.seller_name || conversation?.buyer_name || 'Trader'}
                      </p>
                      <p className="text-xs text-slate-dim truncate">
                        {selectedConversation?.post_title || post?.title || 'Trading item'}
                      </p>
                    </div>
                    <Link to="/trading" className="text-xs text-gold-300 hover:text-gold-200 whitespace-nowrap">
                      Trading Market
                    </Link>
                  </div>
                </header>

                <div className="flex-1 overflow-y-auto p-4 space-y-4">
                  {post && (
                    <Link
                      to={`/trading/post/${post.id}`}
                      className="flex items-center gap-3 p-3 rounded-xl border border-navy-400/20 bg-navy-800/40 hover:border-gold-400/30 transition-colors"
                    >
                      {post.primary_image ? (
                        <img src={post.primary_image} alt={post.title} className="w-14 h-14 rounded-lg object-cover flex-shrink-0" />
                      ) : (
                        <div className="w-14 h-14 rounded-lg bg-navy-700 flex items-center justify-center flex-shrink-0">
                          <svg className="w-6 h-6 text-slate-muted" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159" />
                          </svg>
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-slate-text truncate">{post.title}</p>
                        <p className="text-gold-300 font-bold text-sm">{formatRaw(post.price, post.currency ?? 'PHP')}</p>
                      </div>
                      <svg className="w-4 h-4 text-slate-muted flex-shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                      </svg>
                    </Link>
                  )}

                  <TradeAgreementPanel
                    transaction={transaction}
                    availableBranches={availableBranches}
                    isBuyer={isBuyer}
                    isSeller={isSeller}
                    loadingState={loadingState}
                    onOpenContract={openContractModal}
                    onSelectBranch={handleSelectBranch}
                    onSelectPayment={handleSelectPayment}
                    onSelectFulfillment={handleSelectFulfillment}
                    onOpenOrders={() => navigate('/orders')}
                  />

                  <div className="rounded-xl border border-navy-400/20 bg-navy-900/40 overflow-hidden flex flex-col">
                    <div className="flex-1 overflow-y-auto p-4 space-y-4 max-h-[50vh]">
                      {messages.length === 0 && (
                        <div className="flex flex-col items-center justify-center py-12 text-center">
                          <svg className="w-10 h-10 text-slate-muted mb-3" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M8.625 12a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H8.25m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H12m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0h-.375M21 12c0 4.556-4.03 8.25-9 8.25a9.764 9.764 0 01-2.555-.337A5.972 5.972 0 015.41 20.97a5.969 5.969 0 01-.474-.065 4.48 4.48 0 00.978-2.025c.09-.457-.133-.901-.467-1.226C3.93 16.178 3 14.189 3 12c0-4.556 4.03-8.25 9-8.25s9 3.694 9 8.25z" />
                          </svg>
                          <p className="text-sm text-slate-muted">No messages yet. Start the conversation.</p>
                        </div>
                      )}

                      {messages.map((message, index) => {
                        const previousMessage = messages[index - 1];
                        const showDateSeparator = !previousMessage || !isSameDay(previousMessage.created_at, message.created_at);

                        if (message.type === 'trade_offer') {
                          return (
                            <div key={message.id}>
                              {showDateSeparator && (
                                <div className="flex items-center gap-3 my-3">
                                  <div className="flex-1 h-px bg-navy-400/20" />
                                  <span className="text-xs text-slate-muted">{formatDate(message.created_at)}</span>
                                  <div className="flex-1 h-px bg-navy-400/20" />
                                </div>
                              )}
                              <TradeOfferCard
                                offer={message.offer}
                                isSeller={isSeller}
                                onAccept={handleAcceptOffer}
                                onDecline={handleDeclineOffer}
                              />
                            </div>
                          );
                        }

                        if (typeof message.content === 'string' && message.content.startsWith('[CONTRACT_PDF] ')) {
                          const pdfUrl = message.content.replace('[CONTRACT_PDF] ', '').trim();
                          return (
                            <div key={message.id}>
                              {showDateSeparator && (
                                <div className="flex items-center gap-3 my-3">
                                  <div className="flex-1 h-px bg-navy-400/20" />
                                  <span className="text-xs text-slate-muted">{formatDate(message.created_at)}</span>
                                  <div className="flex-1 h-px bg-navy-400/20" />
                                </div>
                              )}
                              <div className="flex justify-center">
                                <a
                                  href={pdfUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gold-400/10 border border-gold-400/30 text-sm text-gold-300 hover:bg-gold-400/20 transition-colors"
                                >
                                  <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m.75 12l3 3m0 0l3-3m-3 3v-6m-1.5-9H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
                                  </svg>
                                  Download Contract PDF
                                </a>
                              </div>
                            </div>
                          );
                        }

                        const isOwn = message.sender_id === user?.id;
                        const senderName = message.sender_name ?? (isOwn ? getUserDisplayName(user) : 'Other trader');
                        const senderAvatar = message.sender_avatar_url ?? null;

                        return (
                          <div key={message.id}>
                            {showDateSeparator && (
                              <div className="flex items-center gap-3 my-3">
                                <div className="flex-1 h-px bg-navy-400/20" />
                                <span className="text-xs text-slate-muted">{formatDate(message.created_at)}</span>
                                <div className="flex-1 h-px bg-navy-400/20" />
                              </div>
                            )}
                            <div className={`flex gap-2.5 ${isOwn ? 'flex-row-reverse' : 'flex-row'}`}>
                              <Avatar src={senderAvatar} alt={senderName} size="sm" className="flex-shrink-0 mt-0.5" />
                              <div className={`max-w-[75%] space-y-1 ${isOwn ? 'items-end' : 'items-start'} flex flex-col`}>
                                <div className={`px-3 py-2 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap break-words ${
                                  isOwn
                                    ? 'bg-gold-400/20 text-slate-text rounded-tr-sm'
                                    : 'bg-navy-700 text-slate-text rounded-tl-sm'
                                }`}
                                >
                                  {message.content?.split(/(\[image\]\([^)]+\))/).map((part, imageIndex) => {
                                    const imageMatch = part.match(/\[image\]\(([^)]+)\)/);
                                    if (imageMatch) {
                                      return (
                                        <img
                                          key={imageIndex}
                                          src={imageMatch[1]}
                                          alt="attachment"
                                          className="max-w-[200px] rounded-lg mt-1"
                                        />
                                      );
                                    }
                                    return part || null;
                                  })}
                                </div>
                                <span className="text-xs text-slate-muted px-1">{formatTime(message.created_at)}</span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                      <div ref={messagesEndRef} />
                    </div>

                    {showOfferForm && isBuyer && (
                      <div className="border-t border-navy-400/20 p-4">
                        <TradeOfferForm
                          onSubmit={handleSubmitOffer}
                          onCancel={() => setShowOfferForm(false)}
                        />
                      </div>
                    )}

                    <div className="border-t border-navy-400/20 p-3">
                      {attachments.length > 0 && (
                        <div className="flex gap-2 mb-2 flex-wrap">
                          {attachments.map((file, index) => (
                            <div key={index} className="relative w-12 h-12 rounded-lg overflow-hidden bg-navy-700 group">
                              <img src={URL.createObjectURL(file)} alt="" className="w-full h-full object-cover" />
                              <button
                                type="button"
                                onClick={() => setAttachments((prev) => prev.filter((_, currentIndex) => currentIndex !== index))}
                                className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-red-500 text-white text-xs flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                              >
                                x
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      <form onSubmit={handleSendMessage} className="flex items-end gap-2">
                        <button
                          type="button"
                          onClick={() => attachInputRef.current?.click()}
                          disabled={attachments.length >= 5}
                          className="p-2 rounded-lg text-slate-muted hover:text-gold-400 hover:bg-navy-700 transition-colors disabled:opacity-40"
                          title="Attach image"
                        >
                          <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M18.375 12.739l-7.693 7.693a4.5 4.5 0 01-6.364-6.364l10.94-10.94A3 3 0 1119.5 7.372L8.552 18.32m.009-.01l-.01.01m5.699-9.941l-7.81 7.81a1.5 1.5 0 002.112 2.13" />
                          </svg>
                        </button>
                        <input ref={attachInputRef} type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" onChange={handleAttachmentChange} />

                        {isBuyer && post?.is_trade_open && !showOfferForm && (
                          <button
                            type="button"
                            onClick={() => setShowOfferForm(true)}
                            className="p-2 rounded-lg text-slate-muted hover:text-gold-400 hover:bg-navy-700 transition-colors"
                            title="Submit trade offer"
                          >
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" d="M7.5 21L3 16.5m0 0L7.5 12M3 16.5h13.5m0-13.5L21 7.5m0 0L16.5 3M21 7.5H7.5" />
                            </svg>
                          </button>
                        )}

                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={openContractModal}
                          disabled={Boolean(transaction?.contract_signed_at)}
                          loading={loadingState.contract}
                          className="whitespace-nowrap"
                        >
                          {transaction?.contract_signed_at ? 'Contract Signed' : 'Contract'}
                        </Button>

                        <textarea
                          value={messageText}
                          onChange={(event) => setMessageText(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' && !event.shiftKey) {
                              event.preventDefault();
                              handleSendMessage(event);
                            }
                          }}
                          placeholder="Type a message..."
                          rows={1}
                          className="flex-1 px-3 py-2 rounded-xl bg-navy-700 border border-navy-400/30 text-sm text-slate-text placeholder:text-slate-muted focus:outline-none focus:border-gold-400/60 resize-none"
                        />

                        <Button
                          type="submit"
                          size="sm"
                          loading={sending}
                          disabled={!messageText.trim() && attachments.length === 0}
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M6 12L3.269 3.126A59.768 59.768 0 0121.485 12 59.77 59.77 0 013.27 20.876L5.999 12zm0 0h7.5" />
                          </svg>
                        </Button>
                      </form>
                    </div>
                  </div>
                </div>
              </>
            )}
          </section>
        )}
      </div>

      {contractOpen && contractData && (
        <TradeContractModal
          isOpen={contractOpen}
          onClose={() => setContractOpen(false)}
          contractData={contractData}
          currentSelection={isBuyer ? transaction?.buyer_contract_choice : transaction?.seller_contract_choice}
          otherSelection={isBuyer ? transaction?.seller_contract_choice : transaction?.buyer_contract_choice}
          onAgree={handleContractAgree}
        />
      )}
    </div>
  );
}
