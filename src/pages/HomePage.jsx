import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import TradingPostCard from '../components/trading/TradingPostCard';
import Button from '../components/ui/Button';
import { useAuth } from '../context/AuthContext';
import { tradingAPI } from '../services/api';

const HIGHLIGHTS = [
  {
    title: 'Trade-Market First',
    body: 'TrustNest is currently centered on trader-to-trader listings, conversations, and deal discovery.',
  },
  {
    title: 'Community Feed Today',
    body: 'Until friends are added, the homepage shows the live market feed from the wider trading community.',
  },
  {
    title: 'Friends Feed Later',
    body: 'A trader-friends feed is planned, but it will ship after the friend system is ready.',
  },
];

function FeedSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {Array.from({ length: 8 }).map((_, index) => (
        <div key={index} className="glass overflow-hidden rounded-xl border border-navy-400/20 animate-pulse">
          <div className="aspect-[4/3] bg-navy-700" />
          <div className="space-y-2 p-3">
            <div className="h-4 w-3/4 rounded bg-navy-600" />
            <div className="h-4 w-1/2 rounded bg-navy-600" />
            <div className="h-10 rounded-lg bg-navy-700/80" />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function HomePage() {
  const { isAuthenticated } = useAuth();
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let ignore = false;

    async function loadFeed() {
      try {
        setLoading(true);
        setError('');
        const data = await tradingAPI.listPosts();
        if (!ignore) {
          setPosts((data?.posts ?? data ?? []).slice(0, 8));
        }
      } catch (err) {
        if (!ignore) setError(err.message ?? 'Failed to load the trading feed.');
      } finally {
        if (!ignore) setLoading(false);
      }
    }

    loadFeed();
    return () => { ignore = true; };
  }, []);

  return (
    <div className="space-y-12 pb-8">
      <section className="relative overflow-hidden rounded-3xl border border-navy-400/30 bg-[radial-gradient(circle_at_top_left,rgba(251,191,36,0.14),transparent_32%),linear-gradient(135deg,rgba(8,20,38,0.96),rgba(8,20,38,0.78)_52%,rgba(16,37,64,0.92))] p-6 shadow-card md:p-10">
        <div className="max-w-3xl">
          <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-gold-400/30 bg-gold-400/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-gold-300">
            Trade Market Focus
          </p>
          <h1 className="mb-4 text-3xl font-display font-bold leading-tight md:text-5xl">
            The TrustNest homepage is now centered on live trader listings.
          </h1>
          <p className="max-w-2xl text-base text-slate-muted md:text-lg">
            We are still leading with the trading market on the homepage, while buyer, seller, and reseller product services remain open. The future trader-friends feed will arrive once friend connections are built into the platform.
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link to="/trading">
              <Button size="lg">Browse Trading Market</Button>
            </Link>
            <Link to={isAuthenticated ? '/trading/post/new' : '/login'}>
              <Button variant="secondary" size="lg">
                {isAuthenticated ? 'Post a Listing' : 'Sign In'}
              </Button>
            </Link>
          </div>

          <div className="mt-6 max-w-2xl rounded-2xl border border-navy-400/25 bg-navy-900/35 px-4 py-3 text-sm text-slate-muted">
            Trader-friends posts are not filtered yet because the friend system is still pending. For now, this homepage shows the broader community trade feed.
          </div>
        </div>

        <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-gold-400/20 blur-3xl" />
        <div className="pointer-events-none absolute -left-24 -bottom-24 h-60 w-60 rounded-full bg-cyan-500/15 blur-3xl" />
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        {HIGHLIGHTS.map((item) => (
          <article key={item.title} className="glass rounded-2xl border border-navy-400/30 p-5">
            <h2 className="mb-2 text-lg font-display font-semibold">{item.title}</h2>
            <p className="text-sm text-slate-muted">{item.body}</p>
          </article>
        ))}
      </section>

      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-display font-semibold">Trading Feed</h2>
            <p className="text-sm text-slate-muted">Latest active listings from the market while friends-only feeds are still in development.</p>
          </div>
          <Link to="/trading" className="text-sm text-gold-300 hover:text-gold-200 transition-colors">
            View full market
          </Link>
        </div>

        {loading && <FeedSkeleton />}

        {!loading && error && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">
            {error}
          </div>
        )}

        {!loading && !error && posts.length === 0 && (
          <div className="glass rounded-xl p-8 text-center text-slate-muted">
            No trade listings are live yet.
          </div>
        )}

        {!loading && !error && posts.length > 0 && (
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {posts.map((post) => (
              <TradingPostCard key={post.id} post={post} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
