import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { tradingAPI } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { useCurrency } from '../../context/CurrencyContext';
import Avatar from '../../components/ui/Avatar';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Spinner from '../../components/ui/Spinner';
import TradingCommentSection from '../../components/trading/TradingCommentSection';
import TradeContractModal from '../../components/trading/TradeContractModal';

const CONDITION_LABELS = {
    like_new: 'Like New',
    good: 'Good',
    fair: 'Fair',
    poor: 'Poor',
};

const CONDITION_COLORS = {
    like_new: 'green',
    good: 'blue',
    fair: 'orange',
    poor: 'red',
};

const FULFILLMENT_LABELS = {
    meetup: 'Meetup',
    deliver: "Deliver to Buyer's Location",
};

const PAYMENT_LABELS = {
    cash_on_meetup: 'Cash on Meetup',
    online_escrow: 'Online Escrow',
};

export default function TradingPostDetailPage() {
    const { id: postId } = useParams();
    const navigate = useNavigate();
    const { user, isAuthenticated } = useAuth();
    const { socket } = useSocket() ?? {};
    const { formatRaw } = useCurrency();

    const [post, setPost] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    // Media gallery
    const [activeMediaIdx, setActiveMediaIdx] = useState(0);

    // Contract modal
    const [contractOpen, setContractOpen] = useState(false);
    const [contractData, setContractData] = useState(null);
    const [chatLoading, setChatLoading] = useState(false);

    const fetchPost = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            const data = await tradingAPI.getPost(postId);
            setPost(data?.post ?? data);
        } catch (err) {
            setError(err?.message ?? 'Failed to load post.');
        } finally {
            setLoading(false);
        }
    }, [postId]);

    useEffect(() => {
        fetchPost();
    }, [fetchPost]);

    // Socket: new comment
    useEffect(() => {
        if (!socket || !postId) return;
        const handleComment = (comment) => {
            setPost((prev) => {
                if (!prev) return prev;
                return { ...prev, comments: [...(prev.comments ?? []), { ...comment, replies: [] }] };
            });
        };
        socket.on('trading:comment_new', handleComment);
        return () => socket.off('trading:comment_new', handleComment);
    }, [socket, postId]);

    async function handleChat() {
        if (!isAuthenticated) {
            navigate('/login?portal=buyer');
            return;
        }
        setChatLoading(true);
        try {
            const result = await tradingAPI.startChat(postId);
            const conversationId = result?.conversation_id ?? result?.id;
            navigate(`/trading/chat/${conversationId}`);
        } catch (err) {
            alert(err?.message ?? 'Failed to start chat.');
        } finally {
            setChatLoading(false);
        }
    }

    async function handleAgreeToBuy() {
        if (!isAuthenticated) {
            navigate('/login?portal=buyer');
            return;
        }
        // Build contract data from post info
        setContractData({
            seller: {
                full_name: post.seller_name,
                id_number: post.seller_id_number ?? null,
                contact: post.seller_contact ?? null,
            },
            buyer: {
                full_name: user?.full_name ?? user?.email,
                id_number: user?.id_number ?? null,
                contact: user?.phone ?? user?.email,
            },
            item: {
                title: post.title,
                description: post.description,
                condition: CONDITION_LABELS[post.condition] ?? post.condition,
                brand: post.brand,
                price: post.price,
                payment_method: post.payment_method,
            },
            transaction_date: new Date().toLocaleDateString('en-PH'),
        });
        setContractOpen(true);
    }

    async function handleContractAgree(contractOptions) {
        // Start chat first to get conversation_id
        const chatResult = await tradingAPI.startChat(postId);
        const conversationId = chatResult?.conversation_id ?? chatResult?.id;

        // Initiate contract
        await tradingAPI.initiateContract({
            post_id: postId,
            conversation_id: conversationId,
            ...contractOptions,
        });

        setContractOpen(false);
        navigate(`/trading/chat/${conversationId}`);
    }

    async function handleContractDecline() {
        setContractOpen(false);
    }

    if (loading) {
        return (
            <div className="flex items-center justify-center min-h-[50vh]">
                <Spinner />
            </div>
        );
    }

    if (error || !post) {
        return (
            <div className="max-w-3xl mx-auto px-4 py-12 text-center">
                <p className="text-red-400 text-sm">{error || 'Post not found.'}</p>
                <Link to="/trading" className="mt-4 inline-block text-gold-400 hover:text-gold-300 text-sm">
                    ← Back to Trading Market
                </Link>
            </div>
        );
    }

    const allMedia = [
        ...(post.images ?? []).map((url) => ({ type: 'image', url })),
        ...(post.video_url ? [{ type: 'video', url: post.video_url }] : []),
    ];
    const activeMedia = allMedia[activeMediaIdx];
    const isSeller = user?.id === post.seller_id;

    return (
        <div className="max-w-5xl mx-auto px-4 py-8">
            <Link to="/trading" className="inline-flex items-center gap-1 text-sm text-slate-muted hover:text-gold-400 mb-6">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" />
                </svg>
                Back to Trading Market
            </Link>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                {/* Media gallery */}
                <div className="space-y-3">
                    {/* Main media */}
                    <div className="aspect-[4/3] rounded-xl overflow-hidden bg-navy-700">
                        {activeMedia?.type === 'video' ? (
                            <video
                                src={activeMedia.url}
                                controls
                                className="w-full h-full object-contain"
                            />
                        ) : activeMedia?.type === 'image' ? (
                            <img
                                src={activeMedia.url}
                                alt={post.title}
                                className="w-full h-full object-cover"
                            />
                        ) : (
                            <div className="w-full h-full flex items-center justify-center">
                                <svg className="w-16 h-16 text-slate-muted" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909" />
                                </svg>
                            </div>
                        )}
                    </div>

                    {/* Thumbnails */}
                    {allMedia.length > 1 && (
                        <div className="flex gap-2 overflow-x-auto pb-1">
                            {allMedia.map((media, idx) => (
                                <button
                                    key={idx}
                                    type="button"
                                    onClick={() => setActiveMediaIdx(idx)}
                                    className={`flex-shrink-0 w-16 h-16 rounded-lg overflow-hidden border-2 transition-colors ${activeMediaIdx === idx ? 'border-gold-400' : 'border-navy-400/30 hover:border-navy-300/50'}`}
                                >
                                    {media.type === 'video' ? (
                                        <div className="w-full h-full bg-navy-700 flex items-center justify-center">
                                            <svg className="w-6 h-6 text-slate-muted" fill="currentColor" viewBox="0 0 24 24">
                                                <path d="M8 5v14l11-7z" />
                                            </svg>
                                        </div>
                                    ) : (
                                        <img src={media.url} alt="" className="w-full h-full object-cover" />
                                    )}
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                {/* Post details */}
                <div className="space-y-5">
                    {/* Title + badges */}
                    <div>
                        <div className="flex items-start gap-2 flex-wrap mb-2">
                            <Badge color={CONDITION_COLORS[post.condition] ?? 'gray'}>
                                {CONDITION_LABELS[post.condition] ?? post.condition}
                            </Badge>
                            {post.is_trade_open && (
                                <Badge color="purple">Open to Trade</Badge>
                            )}
                            <Badge color="gray">{FULFILLMENT_LABELS[post.fulfillment_method] ?? post.fulfillment_method}</Badge>
                        </div>
                        <h1 className="text-xl font-bold font-display text-slate-text">{post.title}</h1>
                        {post.brand && <p className="text-sm text-slate-muted mt-1">Brand: {post.brand}</p>}
                    </div>

                    {/* Price */}
                    <div className="text-3xl font-bold text-gold-300">
                        {formatRaw(post.price, post.currency ?? 'PHP')}
                    </div>

                    {/* Details */}
                    <div className="space-y-2 text-sm">
                        <div className="flex gap-2">
                            <span className="text-slate-muted w-28 flex-shrink-0">Location</span>
                            <span className="text-slate-text">{post.location}</span>
                        </div>
                        <div className="flex gap-2">
                            <span className="text-slate-muted w-28 flex-shrink-0">Payment</span>
                            <span className="text-slate-text">{PAYMENT_LABELS[post.payment_method] ?? post.payment_method}</span>
                        </div>
                        <div className="flex gap-2">
                            <span className="text-slate-muted w-28 flex-shrink-0">Category</span>
                            <span className="text-slate-text">{post.category}</span>
                        </div>
                    </div>

                    {/* Description */}
                    <div>
                        <p className="text-sm font-semibold text-slate-text mb-1">Description</p>
                        <p className="text-sm text-slate-muted leading-relaxed whitespace-pre-line">{post.description}</p>
                    </div>

                    {/* Seller info */}
                    <div className="flex items-center gap-3 p-4 rounded-xl bg-navy-700/60 border border-navy-400/20">
                        <Avatar src={post.seller_avatar_url} alt={post.seller_name} size="md" />
                        <div className="flex-1 min-w-0">
                            <p className="text-sm font-semibold text-slate-text">{post.seller_name}</p>
                            <p className="text-xs text-slate-muted">Trader Seller</p>
                        </div>
                    </div>

                    {/* Actions — only for non-sellers */}
                    {!isSeller && (
                        <div className="flex gap-3">
                            <Button
                                variant="secondary"
                                fullWidth
                                loading={chatLoading}
                                onClick={handleChat}
                            >
                                <svg className="w-4 h-4 mr-1.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M8.625 12a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H8.25m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H12m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0h-.375M21 12c0 4.556-4.03 8.25-9 8.25a9.764 9.764 0 01-2.555-.337A5.972 5.972 0 015.41 20.97a5.969 5.969 0 01-.474-.065 4.48 4.48 0 00.978-2.025c.09-.457-.133-.901-.467-1.226C3.93 16.178 3 14.189 3 12c0-4.556 4.03-8.25 9-8.25s9 3.694 9 8.25z" />
                                </svg>
                                Chat
                            </Button>
                            <Button
                                variant="primary"
                                fullWidth
                                onClick={handleAgreeToBuy}
                            >
                                Agree to Buy
                            </Button>
                        </div>
                    )}

                    {/* Seller actions */}
                    {isSeller && (
                        <div className="flex gap-3">
                            <Link
                                to={`/trading/post/${postId}/edit`}
                                className="flex-1 text-center px-4 py-2 rounded-xl border border-navy-400/30 text-slate-text text-sm hover:border-gold-400/40 transition-colors"
                            >
                                Edit Listing
                            </Link>
                            <Link
                                to="/trading/my-posts"
                                className="flex-1 text-center px-4 py-2 rounded-xl border border-navy-400/30 text-slate-text text-sm hover:border-gold-400/40 transition-colors"
                            >
                                My Posts
                            </Link>
                        </div>
                    )}
                </div>
            </div>

            {/* Comments */}
            <div className="mt-10 glass rounded-xl p-6">
                <TradingCommentSection
                    postId={postId}
                    sellerId={post.seller_id}
                    initialComments={post.comments ?? []}
                />
            </div>

            {/* Contract modal */}
            {contractOpen && contractData && (
                <TradeContractModal
                    isOpen={contractOpen}
                    onClose={() => setContractOpen(false)}
                    contractData={contractData}
                    onAgree={handleContractAgree}
                    onDecline={handleContractDecline}
                />
            )}
        </div>
    );
}
