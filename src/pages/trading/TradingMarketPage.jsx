import { useState, useEffect, useCallback, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { tradingAPI } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import TradingPostCard from '../../components/trading/TradingPostCard';
import Spinner from '../../components/ui/Spinner';
import Button from '../../components/ui/Button';

const TRADING_PERMITTED_CATEGORIES = [
    'Furniture', 'Appliances', 'Kitchenware', 'Bedding & Linens',
    'Lighting', 'Storage & Organization', 'Home Décor', 'Bathroom Essentials', 'Garden & Outdoor',
];

const FULFILLMENT_OPTIONS = [
    { value: '', label: 'All Methods' },
    { value: 'meetup', label: 'Meetup' },
    { value: 'deliver', label: 'Deliver' },
];

function SkeletonCard() {
    return (
        <div className="glass rounded-xl overflow-hidden border border-navy-400/20 animate-pulse">
            <div className="aspect-[4/3] bg-navy-700" />
            <div className="p-3 space-y-2">
                <div className="h-4 bg-navy-600 rounded w-3/4" />
                <div className="h-4 bg-navy-600 rounded w-1/2" />
                <div className="flex items-center gap-2 pt-1 border-t border-navy-400/20">
                    <div className="w-8 h-8 rounded-full bg-navy-600" />
                    <div className="flex-1 space-y-1">
                        <div className="h-3 bg-navy-600 rounded w-2/3" />
                        <div className="h-3 bg-navy-600 rounded w-1/2" />
                    </div>
                </div>
            </div>
        </div>
    );
}

export default function TradingMarketPage() {
    const { isAuthenticated } = useAuth();
    const { socket } = useSocket() ?? {};
    const [searchParams] = useSearchParams();
    const queryFromUrl = searchParams.get('q') ?? '';

    const [posts, setPosts] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    // Filters
    const [searchQuery, setSearchQuery] = useState(queryFromUrl);
    const [debouncedSearch, setDebouncedSearch] = useState(queryFromUrl);
    const [category, setCategory] = useState('');
    const [minPrice, setMinPrice] = useState('');
    const [maxPrice, setMaxPrice] = useState('');
    const [location, setLocation] = useState('');
    const [fulfillmentMethod, setFulfillmentMethod] = useState('');

    const debounceRef = useRef(null);

    // Debounce search input 300ms
    useEffect(() => {
        if (debounceRef.current) clearTimeout(debounceRef.current);
        debounceRef.current = setTimeout(() => {
            setDebouncedSearch(searchQuery);
        }, 300);
        return () => clearTimeout(debounceRef.current);
    }, [searchQuery]);

    useEffect(() => {
        setSearchQuery(queryFromUrl);
        setDebouncedSearch(queryFromUrl);
    }, [queryFromUrl]);

    const fetchPosts = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            const filters = {};
            if (debouncedSearch) filters.q = debouncedSearch;
            if (category) filters.category = category;
            if (minPrice) filters.min_price = minPrice;
            if (maxPrice) filters.max_price = maxPrice;
            if (location) filters.location = location;
            if (fulfillmentMethod) filters.fulfillment_method = fulfillmentMethod;

            const data = await tradingAPI.listPosts(filters);
            setPosts(data?.posts ?? data ?? []);
        } catch (err) {
            setError(err?.message ?? 'Failed to load posts.');
        } finally {
            setLoading(false);
        }
    }, [debouncedSearch, category, minPrice, maxPrice, location, fulfillmentMethod]);

    useEffect(() => {
        fetchPosts();
    }, [fetchPosts]);

    // Socket: new post published
    useEffect(() => {
        if (!socket) return;
        const handleNewPost = (post) => {
            setPosts((prev) => [post, ...prev]);
        };
        socket.on('trading:post_new', handleNewPost);
        return () => socket.off('trading:post_new', handleNewPost);
    }, [socket]);

    function clearFilters() {
        setSearchQuery('');
        setDebouncedSearch('');
        setCategory('');
        setMinPrice('');
        setMaxPrice('');
        setLocation('');
        setFulfillmentMethod('');
    }

    const hasFilters = searchQuery || category || minPrice || maxPrice || location || fulfillmentMethod;

    return (
        <div className="max-w-7xl mx-auto px-4 py-8 space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between gap-4 flex-wrap">
                <div>
                    <h1 className="text-2xl font-bold font-display text-slate-text">Trading Market</h1>
                    <p className="text-sm text-slate-muted mt-1">Buy and sell used home essentials with fellow Traders</p>
                </div>
                {isAuthenticated && (
                    <Link
                        to="/trading/post/new"
                        className="px-4 py-2 rounded-xl bg-gradient-to-r from-gold-500 to-gold-300 text-navy-900 font-semibold text-sm hover:brightness-110 transition-all"
                    >
                        + Post a Listing
                    </Link>
                )}
            </div>

            {/* Search + Filters */}
            <div className="glass rounded-xl p-4 space-y-4">
                {/* Search */}
                <div className="relative">
                    <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-muted" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
                    </svg>
                    <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search by title, description, or brand…"
                        className="w-full pl-9 pr-4 py-2.5 rounded-xl bg-navy-700 border border-navy-400/30 text-slate-text placeholder:text-slate-muted focus:outline-none focus:border-gold-400/60 text-sm"
                    />
                </div>

                {/* Filter row */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                    <select
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        className="px-3 py-2 rounded-xl bg-navy-700 border border-navy-400/30 text-slate-text text-sm focus:outline-none focus:border-gold-400/60"
                    >
                        <option value="">All Categories</option>
                        {TRADING_PERMITTED_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>{cat}</option>
                        ))}
                    </select>

                    <input
                        type="number"
                        min="0"
                        value={minPrice}
                        onChange={(e) => setMinPrice(e.target.value)}
                        placeholder="Min price"
                        className="px-3 py-2 rounded-xl bg-navy-700 border border-navy-400/30 text-slate-text placeholder:text-slate-muted text-sm focus:outline-none focus:border-gold-400/60"
                    />

                    <input
                        type="number"
                        min="0"
                        value={maxPrice}
                        onChange={(e) => setMaxPrice(e.target.value)}
                        placeholder="Max price"
                        className="px-3 py-2 rounded-xl bg-navy-700 border border-navy-400/30 text-slate-text placeholder:text-slate-muted text-sm focus:outline-none focus:border-gold-400/60"
                    />

                    <input
                        type="text"
                        value={location}
                        onChange={(e) => setLocation(e.target.value)}
                        placeholder="Location"
                        className="px-3 py-2 rounded-xl bg-navy-700 border border-navy-400/30 text-slate-text placeholder:text-slate-muted text-sm focus:outline-none focus:border-gold-400/60"
                    />

                    <select
                        value={fulfillmentMethod}
                        onChange={(e) => setFulfillmentMethod(e.target.value)}
                        className="px-3 py-2 rounded-xl bg-navy-700 border border-navy-400/30 text-slate-text text-sm focus:outline-none focus:border-gold-400/60"
                    >
                        {FULFILLMENT_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                    </select>
                </div>

                {hasFilters && (
                    <div className="flex justify-end">
                        <button
                            type="button"
                            onClick={clearFilters}
                            className="text-xs text-gold-400 hover:text-gold-300"
                        >
                            Clear filters
                        </button>
                    </div>
                )}
            </div>

            {/* Error */}
            {error && (
                <div className="p-4 rounded-xl bg-red-400/10 border border-red-400/30 text-sm text-red-400 flex items-center justify-between">
                    <span>{error}</span>
                    <Button size="sm" variant="ghost" onClick={fetchPosts}>Retry</Button>
                </div>
            )}

            {/* Post grid */}
            {loading ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
                    {Array.from({ length: 10 }).map((_, i) => <SkeletonCard key={i} />)}
                </div>
            ) : posts.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 text-center">
                    <svg className="w-16 h-16 text-slate-muted mb-4" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 7.5l-.625 10.632a2.25 2.25 0 01-2.247 2.118H6.622a2.25 2.25 0 01-2.247-2.118L3.75 7.5M10 11.25h4M3.375 7.5h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125z" />
                    </svg>
                    <p className="text-slate-text font-semibold text-lg">No listings found</p>
                    <p className="text-slate-muted text-sm mt-1">
                        {hasFilters ? 'Try adjusting your filters or search query.' : 'Be the first to post a listing!'}
                    </p>
                    {hasFilters && (
                        <button type="button" onClick={clearFilters} className="mt-4 text-sm text-gold-400 hover:text-gold-300">
                            Clear all filters
                        </button>
                    )}
                </div>
            ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
                    {posts.map((post) => (
                        <TradingPostCard key={post.id} post={post} />
                    ))}
                </div>
            )}
        </div>
    );
}
