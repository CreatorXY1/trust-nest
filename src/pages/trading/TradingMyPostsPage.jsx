import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { tradingAPI } from '../../services/api';
import Avatar from '../../components/ui/Avatar';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Spinner from '../../components/ui/Spinner';
import { useCurrency } from '../../context/CurrencyContext';

const TABS = [
    { key: 'active', label: 'Active' },
    { key: 'sold', label: 'Sold' },
    { key: 'deleted', label: 'Deleted' },
];

const CONDITION_LABELS = {
    like_new: 'Like New',
    good: 'Good',
    fair: 'Fair',
    poor: 'Poor',
};

const STATUS_COLORS = {
    active: 'green',
    sold: 'blue',
    deleted: 'red',
};

export default function TradingMyPostsPage() {
    const navigate = useNavigate();
    const { formatRaw } = useCurrency();

    const [posts, setPosts] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [activeTab, setActiveTab] = useState('active');
    const [actionLoading, setActionLoading] = useState(null); // postId being acted on

    useEffect(() => {
        setLoading(true);
        setError('');
        tradingAPI.myPosts()
            .then((data) => setPosts(data?.posts ?? data ?? []))
            .catch((err) => setError(err?.message ?? 'Failed to load posts.'))
            .finally(() => setLoading(false));
    }, []);

    const filteredPosts = posts.filter((p) => p.status === activeTab);

    async function handleMarkSold(postId) {
        if (!confirm('Mark this post as sold?')) return;
        setActionLoading(postId + ':sold');
        try {
            await tradingAPI.markSold(postId);
            setPosts((prev) => prev.map((p) => p.id === postId ? { ...p, status: 'sold' } : p));
        } catch (err) {
            alert(err?.message ?? 'Failed to mark as sold.');
        } finally {
            setActionLoading(null);
        }
    }

    async function handleDelete(postId) {
        if (!confirm('Delete this post? This cannot be undone.')) return;
        setActionLoading(postId + ':delete');
        try {
            await tradingAPI.deletePost(postId);
            setPosts((prev) => prev.map((p) => p.id === postId ? { ...p, status: 'deleted' } : p));
        } catch (err) {
            alert(err?.message ?? 'Failed to delete post.');
        } finally {
            setActionLoading(null);
        }
    }

    return (
        <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between gap-4 flex-wrap">
                <div>
                    <h1 className="text-2xl font-bold font-display text-slate-text">My Posts</h1>
                    <p className="text-sm text-slate-muted mt-1">Manage your trading listings</p>
                </div>
                <Link
                    to="/trading/post/new"
                    className="px-4 py-2 rounded-xl bg-gradient-to-r from-gold-500 to-gold-300 text-navy-900 font-semibold text-sm hover:brightness-110 transition-all"
                >
                    + New Listing
                </Link>
            </div>

            {/* Tabs */}
            <div className="flex gap-1 p-1 rounded-xl bg-navy-800 border border-navy-400/20 w-fit">
                {TABS.map((tab) => {
                    const count = posts.filter((p) => p.status === tab.key).length;
                    return (
                        <button
                            key={tab.key}
                            type="button"
                            onClick={() => setActiveTab(tab.key)}
                            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${activeTab === tab.key
                                ? 'bg-navy-600 text-slate-text'
                                : 'text-slate-muted hover:text-slate-text'
                                }`}
                        >
                            {tab.label}
                            {count > 0 && (
                                <span className="ml-1.5 text-xs text-slate-muted">({count})</span>
                            )}
                        </button>
                    );
                })}
            </div>

            {/* Error */}
            {error && (
                <div className="p-4 rounded-xl bg-red-400/10 border border-red-400/30 text-sm text-red-400">
                    {error}
                </div>
            )}

            {/* Content */}
            {loading ? (
                <div className="flex items-center justify-center py-20">
                    <Spinner />
                </div>
            ) : filteredPosts.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 text-center">
                    <p className="text-slate-text font-semibold">No {activeTab} posts</p>
                    <p className="text-slate-muted text-sm mt-1">
                        {activeTab === 'active' ? 'Create a new listing to get started.' : `You have no ${activeTab} posts.`}
                    </p>
                    {activeTab === 'active' && (
                        <Link to="/trading/post/new" className="mt-4 text-sm text-gold-400 hover:text-gold-300">
                            Post a listing →
                        </Link>
                    )}
                </div>
            ) : (
                <div className="space-y-3">
                    {filteredPosts.map((post) => (
                        <div
                            key={post.id}
                            className="glass rounded-xl p-4 flex gap-4 items-start border border-navy-400/20"
                        >
                            {/* Thumbnail */}
                            <div className="w-20 h-20 rounded-lg overflow-hidden bg-navy-700 flex-shrink-0">
                                {post.primary_image || post.images?.[0] ? (
                                    <img
                                        src={post.primary_image ?? post.images[0]}
                                        alt={post.title}
                                        className="w-full h-full object-cover"
                                    />
                                ) : (
                                    <div className="w-full h-full flex items-center justify-center">
                                        <svg className="w-8 h-8 text-slate-muted" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159" />
                                        </svg>
                                    </div>
                                )}
                            </div>

                            {/* Info */}
                            <div className="flex-1 min-w-0">
                                <div className="flex items-start justify-between gap-2 flex-wrap">
                                    <div>
                                        <Link
                                            to={`/trading/post/${post.id}`}
                                            className="text-sm font-semibold text-slate-text hover:text-gold-400 transition-colors line-clamp-1"
                                        >
                                            {post.title}
                                        </Link>
                                        <p className="text-xs text-slate-muted mt-0.5">
                                            {CONDITION_LABELS[post.condition] ?? post.condition} · {post.location}
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <span className="text-gold-300 font-bold text-sm">
                                            {formatRaw(post.price, post.currency ?? 'PHP')}
                                        </span>
                                        <Badge color={STATUS_COLORS[post.status] ?? 'gray'}>
                                            {post.status.charAt(0).toUpperCase() + post.status.slice(1)}
                                        </Badge>
                                    </div>
                                </div>

                                {/* Actions */}
                                {post.status === 'active' && (
                                    <div className="flex gap-2 mt-3 flex-wrap">
                                        <Button
                                            size="sm"
                                            variant="secondary"
                                            onClick={() => navigate(`/trading/post/${post.id}/edit`)}
                                        >
                                            Edit
                                        </Button>
                                        <Button
                                            size="sm"
                                            variant="secondary"
                                            loading={actionLoading === post.id + ':sold'}
                                            disabled={actionLoading !== null}
                                            onClick={() => handleMarkSold(post.id)}
                                        >
                                            Mark as Sold
                                        </Button>
                                        <Button
                                            size="sm"
                                            variant="danger"
                                            loading={actionLoading === post.id + ':delete'}
                                            disabled={actionLoading !== null}
                                            onClick={() => handleDelete(post.id)}
                                        >
                                            Delete
                                        </Button>
                                    </div>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
