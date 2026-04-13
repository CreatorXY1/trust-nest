import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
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

function formatTime(dateStr) {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    return d.toLocaleTimeString('en-PH', { hour: '2-digit', minute: '2-digit' });
}

function formatDate(dateStr) {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    return d.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
}

function isSameDay(a, b) {
    const da = new Date(a);
    const db = new Date(b);
    return da.getFullYear() === db.getFullYear() &&
        da.getMonth() === db.getMonth() &&
        da.getDate() === db.getDate();
}

// ── Trade Offer Form ──────────────────────────────────────────────────────────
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

    function set(field, value) {
        setForm((prev) => ({ ...prev, [field]: value }));
        setErrors((prev) => ({ ...prev, [field]: '' }));
    }

    function handlePhotoChange(e) {
        const files = Array.from(e.target.files ?? []);
        setPhotoFiles((prev) => [...prev, ...files].slice(0, 5));
        e.target.value = '';
    }

    function removePhoto(idx) {
        setPhotoFiles((prev) => prev.filter((_, i) => i !== idx));
    }

    async function handleSubmit(e) {
        e.preventDefault();
        const errs = {};
        if (!form.offered_item_title.trim()) errs.offered_item_title = 'Title is required.';
        if (!form.offered_item_condition) errs.offered_item_condition = 'Condition is required.';
        if (!form.offered_item_description.trim()) errs.offered_item_description = 'Description is required.';
        if (photoFiles.length === 0) errs.photos = 'At least one photo is required.';
        if (Object.keys(errs).length > 0) { setErrors(errs); return; }

        setSubmitting(true);
        try {
            // Upload photos first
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
        <form onSubmit={handleSubmit} className="space-y-4 p-4 rounded-xl bg-navy-700 border border-navy-400/30">
            <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-slate-text">Submit Trade Offer</p>
                <button type="button" onClick={onCancel} className="text-slate-muted hover:text-slate-text text-xs">Cancel</button>
            </div>

            <div>
                <label className="block text-xs font-medium text-slate-muted mb-1">Item Title <span className="text-red-400">*</span></label>
                <input
                    type="text"
                    value={form.offered_item_title}
                    onChange={(e) => set('offered_item_title', e.target.value)}
                    placeholder="What are you offering?"
                    className="w-full px-3 py-2 rounded-lg bg-navy-800 border border-navy-400/30 text-sm text-slate-text placeholder:text-slate-muted focus:outline-none focus:border-gold-400/60"
                />
                {errors.offered_item_title && <p className="text-xs text-red-400 mt-1">{errors.offered_item_title}</p>}
            </div>

            <div>
                <label className="block text-xs font-medium text-slate-muted mb-1">Condition <span className="text-red-400">*</span></label>
                <select
                    value={form.offered_item_condition}
                    onChange={(e) => set('offered_item_condition', e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-navy-800 border border-navy-400/30 text-sm text-slate-text focus:outline-none focus:border-gold-400/60"
                >
                    <option value="">Select condition</option>
                    {CONDITION_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                </select>
                {errors.offered_item_condition && <p className="text-xs text-red-400 mt-1">{errors.offered_item_condition}</p>}
            </div>

            <div>
                <label className="block text-xs font-medium text-slate-muted mb-1">Description <span className="text-red-400">*</span></label>
                <textarea
                    value={form.offered_item_description}
                    onChange={(e) => set('offered_item_description', e.target.value)}
                    placeholder="Describe your item…"
                    rows={3}
                    className="w-full px-3 py-2 rounded-lg bg-navy-800 border border-navy-400/30 text-sm text-slate-text placeholder:text-slate-muted focus:outline-none focus:border-gold-400/60 resize-none"
                />
                {errors.offered_item_description && <p className="text-xs text-red-400 mt-1">{errors.offered_item_description}</p>}
            </div>

            {/* Photos */}
            <div>
                <label className="block text-xs font-medium text-slate-muted mb-1">Photos <span className="text-red-400">*</span></label>
                <div className="flex gap-2 flex-wrap">
                    {photoFiles.map((file, idx) => (
                        <div key={idx} className="relative w-16 h-16 rounded-lg overflow-hidden bg-navy-800 group">
                            <img src={URL.createObjectURL(file)} alt="" className="w-full h-full object-cover" />
                            <button
                                type="button"
                                onClick={() => removePhoto(idx)}
                                className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-red-500 text-white text-xs flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                            >×</button>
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

            {errors.submit && (
                <p className="text-xs text-red-400">{errors.submit}</p>
            )}

            <Button type="submit" fullWidth loading={submitting}>Submit Trade Offer</Button>
        </form>
    );
}

// ── Main Chat Page ────────────────────────────────────────────────────────────
export default function TradingChatPage() {
    const { conversationId } = useParams();
    const navigate = useNavigate();
    const { user } = useAuth();
    const { socket } = useSocket() ?? {};
    const { formatRaw } = useCurrency();

    const [chatData, setChatData] = useState(null); // { messages, post, conversation }
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    // Message input
    const [messageText, setMessageText] = useState('');
    const [attachments, setAttachments] = useState([]); // File[]
    const [sending, setSending] = useState(false);
    const attachInputRef = useRef(null);

    // Trade offer form
    const [showOfferForm, setShowOfferForm] = useState(false);

    // Contract modal
    const [contractOpen, setContractOpen] = useState(false);
    const [contractData, setContractData] = useState(null);

    // Notification banner
    const [notification, setNotification] = useState(null);

    const messagesEndRef = useRef(null);

    const fetchChat = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            const data = await tradingAPI.getChatMessages(conversationId);
            setChatData(data);
        } catch (err) {
            setError(err?.message ?? 'Failed to load chat.');
        } finally {
            setLoading(false);
        }
    }, [conversationId]);

    useEffect(() => {
        fetchChat();
    }, [fetchChat]);

    // Scroll to bottom when messages change
    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [chatData?.messages?.length]);

    // Socket.IO listeners
    useEffect(() => {
        if (!socket) return;

        // Join conversation room
        socket.emit('trading:join_chat', conversationId);

        const handleMessageNew = (msg) => {
            setChatData((prev) => {
                if (!prev) return prev;
                const already = prev.messages?.some((m) => m.id === msg.id);
                if (already) return prev;
                return { ...prev, messages: [...(prev.messages ?? []), msg] };
            });
        };

        const handleOfferReceived = (offer) => {
            setChatData((prev) => {
                if (!prev) return prev;
                const offerMsg = {
                    id: `offer-${offer.id}`,
                    type: 'trade_offer',
                    offer,
                    created_at: offer.created_at,
                    sender_id: offer.offered_by,
                };
                return { ...prev, messages: [...(prev.messages ?? []), offerMsg] };
            });
            showNotification('New trade offer received');
        };

        const handleOfferAccepted = ({ offer_id }) => {
            setChatData((prev) => {
                if (!prev) return prev;
                return {
                    ...prev,
                    messages: prev.messages.map((m) =>
                        m.type === 'trade_offer' && m.offer?.id === offer_id
                            ? { ...m, offer: { ...m.offer, status: 'accepted' } }
                            : m
                    ),
                };
            });
            showNotification('Trade offer accepted! You can now proceed to contract.');
        };

        const handleOfferDeclined = ({ offer_id }) => {
            setChatData((prev) => {
                if (!prev) return prev;
                return {
                    ...prev,
                    messages: prev.messages.map((m) =>
                        m.type === 'trade_offer' && m.offer?.id === offer_id
                            ? { ...m, offer: { ...m.offer, status: 'declined' } }
                            : m
                    ),
                };
            });
            showNotification('Trade offer was declined.');
        };

        const handleContractProposed = (data) => {
            showNotification('Contract proposed — review and respond.');
            openContractModal(data);
        };

        const handleContractReady = ({ pdf_url }) => {
            showNotification('Contract PDF is ready!');
            setChatData((prev) => {
                if (!prev) return prev;
                const pdfMsg = {
                    id: `pdf-${Date.now()}`,
                    type: 'contract_pdf',
                    pdf_url,
                    created_at: new Date().toISOString(),
                };
                return { ...prev, messages: [...(prev.messages ?? []), pdfMsg] };
            });
        };

        const handlePaymentReleased = () => showNotification('Payment has been released to the seller.');
        const handlePaymentHeld = () => showNotification('Payment is now held in escrow.');
        const handleContractDeclined = () => showNotification('The contract was declined. Transaction cancelled.');

        socket.on('trading:message_new', handleMessageNew);
        socket.on('trading:offer_received', handleOfferReceived);
        socket.on('trading:offer_accepted', handleOfferAccepted);
        socket.on('trading:offer_declined', handleOfferDeclined);
        socket.on('trading:contract_proposed', handleContractProposed);
        socket.on('trading:contract_ready', handleContractReady);
        socket.on('trading:payment_released', handlePaymentReleased);
        socket.on('trading:payment_held', handlePaymentHeld);
        socket.on('trading:contract_declined', handleContractDeclined);

        return () => {
            socket.emit('trading:leave_chat', conversationId);
            socket.off('trading:message_new', handleMessageNew);
            socket.off('trading:offer_received', handleOfferReceived);
            socket.off('trading:offer_accepted', handleOfferAccepted);
            socket.off('trading:offer_declined', handleOfferDeclined);
            socket.off('trading:contract_proposed', handleContractProposed);
            socket.off('trading:contract_ready', handleContractReady);
            socket.off('trading:payment_released', handlePaymentReleased);
            socket.off('trading:payment_held', handlePaymentHeld);
            socket.off('trading:contract_declined', handleContractDeclined);
        };
    }, [socket, conversationId]);

    function showNotification(msg) {
        setNotification(msg);
        setTimeout(() => setNotification(null), 4000);
    }

    function openContractModal(data) {
        const post = chatData?.post ?? data?.post;
        const conversation = chatData?.conversation ?? data?.conversation;
        setContractData({
            seller: {
                full_name: post?.seller_name ?? conversation?.seller_name,
                id_number: null,
                contact: null,
            },
            buyer: {
                full_name: user?.full_name ?? user?.email,
                id_number: user?.id_number ?? null,
                contact: user?.phone ?? user?.email,
            },
            item: {
                title: post?.title,
                description: post?.description,
                condition: post?.condition,
                brand: post?.brand,
                price: post?.price,
                payment_method: post?.payment_method,
            },
            transaction_date: new Date().toLocaleDateString('en-PH'),
        });
        setContractOpen(true);
    }

    async function handleSendMessage(e) {
        e.preventDefault();
        if (!messageText.trim() && attachments.length === 0) return;
        setSending(true);
        try {
            let content = messageText.trim();
            // Upload attachments if any
            if (attachments.length > 0) {
                const uploadResult = await tradingAPI.uploadPostMedia(attachments);
                const urls = uploadResult?.urls ?? uploadResult ?? [];
                const urlList = urls.map((u) => `[image](${u})`).join(' ');
                content = content ? `${content}\n${urlList}` : urlList;
            }
            const result = await tradingAPI.sendChatMessage(conversationId, content);
            const newMsg = result?.message ?? result;
            setChatData((prev) => {
                if (!prev) return prev;
                const already = prev.messages?.some((m) => m.id === newMsg?.id);
                if (already) return prev;
                return { ...prev, messages: [...(prev.messages ?? []), newMsg] };
            });
            setMessageText('');
            setAttachments([]);
        } catch (err) {
            showNotification(err?.message ?? 'Failed to send message.');
        } finally {
            setSending(false);
        }
    }

    async function handleSubmitOffer(offerData) {
        await tradingAPI.submitTradeOffer(conversationId, offerData);
        setShowOfferForm(false);
        showNotification('Trade offer sent!');
    }

    async function handleAcceptOffer(offerId) {
        await tradingAPI.respondToOffer(conversationId, offerId, true);
        setChatData((prev) => {
            if (!prev) return prev;
            return {
                ...prev,
                messages: prev.messages.map((m) =>
                    m.type === 'trade_offer' && m.offer?.id === offerId
                        ? { ...m, offer: { ...m.offer, status: 'accepted' } }
                        : m
                ),
            };
        });
        showNotification('Offer accepted! Proceed to contract agreement.');
    }

    async function handleDeclineOffer(offerId) {
        await tradingAPI.respondToOffer(conversationId, offerId, false);
        setChatData((prev) => {
            if (!prev) return prev;
            return {
                ...prev,
                messages: prev.messages.map((m) =>
                    m.type === 'trade_offer' && m.offer?.id === offerId
                        ? { ...m, offer: { ...m.offer, status: 'declined' } }
                        : m
                ),
            };
        });
    }

    async function handleContractAgree(contractOptions) {
        const post = chatData?.post;
        await tradingAPI.initiateContract({
            post_id: post?.id,
            conversation_id: conversationId,
            ...contractOptions,
        });
        setContractOpen(false);
        showNotification('Contract submitted. Waiting for seller to respond.');
    }

    function handleAttachmentChange(e) {
        const files = Array.from(e.target.files ?? []);
        setAttachments((prev) => [...prev, ...files].slice(0, 5));
        e.target.value = '';
    }

    if (loading) {
        return (
            <div className="flex items-center justify-center min-h-[50vh]">
                <Spinner />
            </div>
        );
    }

    if (error) {
        return (
            <div className="max-w-2xl mx-auto px-4 py-12 text-center">
                <p className="text-red-400 text-sm">{error}</p>
                <Link to="/trading" className="mt-4 inline-block text-gold-400 hover:text-gold-300 text-sm">
                    ← Back to Trading Market
                </Link>
            </div>
        );
    }

    const post = chatData?.post;
    const messages = chatData?.messages ?? [];
    const conversation = chatData?.conversation;
    const isSeller = user?.id === (post?.seller_id ?? conversation?.seller_id);
    const isBuyer = !isSeller;

    return (
        <div className="max-w-3xl mx-auto px-4 py-6 flex flex-col gap-4" style={{ minHeight: 'calc(100vh - 4rem)' }}>
            {/* Notification banner */}
            {notification && (
                <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-navy-700 border border-gold-400/40 text-sm text-slate-text shadow-lg animate-fade-in">
                    {notification}
                </div>
            )}

            {/* Back link */}
            <Link to="/trading" className="inline-flex items-center gap-1 text-sm text-slate-muted hover:text-gold-400 w-fit">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" />
                </svg>
                Back to Trading Market
            </Link>

            {/* Post summary header */}
            {post && (
                <Link
                    to={`/trading/post/${post.id}`}
                    className="flex items-center gap-3 p-3 rounded-xl glass border border-navy-400/20 hover:border-gold-400/30 transition-colors"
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

            {/* Message list */}
            <div className="flex-1 glass rounded-xl border border-navy-400/20 overflow-hidden flex flex-col">
                <div className="flex-1 overflow-y-auto p-4 space-y-4 max-h-[60vh]">
                    {messages.length === 0 && (
                        <div className="flex flex-col items-center justify-center py-12 text-center">
                            <svg className="w-10 h-10 text-slate-muted mb-3" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M8.625 12a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H8.25m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H12m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0h-.375M21 12c0 4.556-4.03 8.25-9 8.25a9.764 9.764 0 01-2.555-.337A5.972 5.972 0 015.41 20.97a5.969 5.969 0 01-.474-.065 4.48 4.48 0 00.978-2.025c.09-.457-.133-.901-.467-1.226C3.93 16.178 3 14.189 3 12c0-4.556 4.03-8.25 9-8.25s9 3.694 9 8.25z" />
                            </svg>
                            <p className="text-sm text-slate-muted">No messages yet. Start the conversation!</p>
                        </div>
                    )}

                    {messages.map((msg, idx) => {
                        const prevMsg = messages[idx - 1];
                        const showDateSep = !prevMsg || !isSameDay(prevMsg.created_at, msg.created_at);

                        // Trade offer message
                        if (msg.type === 'trade_offer') {
                            return (
                                <div key={msg.id}>
                                    {showDateSep && (
                                        <div className="flex items-center gap-3 my-3">
                                            <div className="flex-1 h-px bg-navy-400/20" />
                                            <span className="text-xs text-slate-muted">{formatDate(msg.created_at)}</span>
                                            <div className="flex-1 h-px bg-navy-400/20" />
                                        </div>
                                    )}
                                    <TradeOfferCard
                                        offer={msg.offer}
                                        isSeller={isSeller}
                                        onAccept={handleAcceptOffer}
                                        onDecline={handleDeclineOffer}
                                    />
                                </div>
                            );
                        }

                        // Contract PDF message
                        if (msg.type === 'contract_pdf') {
                            return (
                                <div key={msg.id} className="flex justify-center">
                                    <a
                                        href={msg.pdf_url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gold-400/10 border border-gold-400/30 text-sm text-gold-300 hover:bg-gold-400/20 transition-colors"
                                    >
                                        <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m.75 12l3 3m0 0l3-3m-3 3v-6m-1.5-9H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
                                        </svg>
                                        Download Contract PDF
                                    </a>
                                </div>
                            );
                        }

                        // Regular message
                        const isOwn = msg.sender_id === user?.id;
                        const senderName = msg.sender_name ?? (isOwn ? (user?.full_name ?? 'You') : 'Other');
                        const senderAvatar = msg.sender_avatar_url ?? null;

                        return (
                            <div key={msg.id}>
                                {showDateSep && (
                                    <div className="flex items-center gap-3 my-3">
                                        <div className="flex-1 h-px bg-navy-400/20" />
                                        <span className="text-xs text-slate-muted">{formatDate(msg.created_at)}</span>
                                        <div className="flex-1 h-px bg-navy-400/20" />
                                    </div>
                                )}
                                <div className={`flex gap-2.5 ${isOwn ? 'flex-row-reverse' : 'flex-row'}`}>
                                    <Avatar src={senderAvatar} alt={senderName} size="sm" className="flex-shrink-0 mt-0.5" />
                                    <div className={`max-w-[70%] space-y-1 ${isOwn ? 'items-end' : 'items-start'} flex flex-col`}>
                                        <div className={`px-3 py-2 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap break-words ${isOwn
                                            ? 'bg-gold-400/20 text-slate-text rounded-tr-sm'
                                            : 'bg-navy-700 text-slate-text rounded-tl-sm'
                                            }`}>
                                            {/* Render image links inline */}
                                            {msg.content?.split(/(\[image\]\([^)]+\))/).map((part, i) => {
                                                const imgMatch = part.match(/\[image\]\(([^)]+)\)/);
                                                if (imgMatch) {
                                                    return (
                                                        <img
                                                            key={i}
                                                            src={imgMatch[1]}
                                                            alt="attachment"
                                                            className="max-w-[200px] rounded-lg mt-1"
                                                        />
                                                    );
                                                }
                                                return part || null;
                                            })}
                                        </div>
                                        <span className="text-xs text-slate-muted px-1">{formatTime(msg.created_at)}</span>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                    <div ref={messagesEndRef} />
                </div>

                {/* Trade offer form */}
                {showOfferForm && isBuyer && (
                    <div className="border-t border-navy-400/20 p-4">
                        <TradeOfferForm
                            onSubmit={handleSubmitOffer}
                            onCancel={() => setShowOfferForm(false)}
                        />
                    </div>
                )}

                {/* Message input */}
                <div className="border-t border-navy-400/20 p-3">
                    {/* Attachment previews */}
                    {attachments.length > 0 && (
                        <div className="flex gap-2 mb-2 flex-wrap">
                            {attachments.map((file, idx) => (
                                <div key={idx} className="relative w-12 h-12 rounded-lg overflow-hidden bg-navy-700 group">
                                    <img src={URL.createObjectURL(file)} alt="" className="w-full h-full object-cover" />
                                    <button
                                        type="button"
                                        onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                                        className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-red-500 text-white text-xs flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                                    >×</button>
                                </div>
                            ))}
                        </div>
                    )}

                    <form onSubmit={handleSendMessage} className="flex items-end gap-2">
                        {/* Attach button */}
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

                        {/* Trade offer button — only for buyer when post is trade-open */}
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

                        {/* Agree to Buy button — only for buyer */}
                        {isBuyer && (
                            <button
                                type="button"
                                onClick={() => openContractModal({})}
                                className="px-3 py-2 rounded-lg text-xs font-medium text-gold-300 border border-gold-400/30 hover:bg-gold-400/10 transition-colors whitespace-nowrap"
                            >
                                Agree to Buy
                            </button>
                        )}

                        <textarea
                            value={messageText}
                            onChange={(e) => setMessageText(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' && !e.shiftKey) {
                                    e.preventDefault();
                                    handleSendMessage(e);
                                }
                            }}
                            placeholder="Type a message…"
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

            {/* Contract modal */}
            {contractOpen && contractData && (
                <TradeContractModal
                    isOpen={contractOpen}
                    onClose={() => setContractOpen(false)}
                    contractData={contractData}
                    onAgree={handleContractAgree}
                    onDecline={() => setContractOpen(false)}
                />
            )}
        </div>
    );
}
