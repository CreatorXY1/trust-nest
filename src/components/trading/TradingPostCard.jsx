import { Link } from 'react-router-dom';
import Avatar from '../ui/Avatar';
import Badge from '../ui/Badge';
import { useCurrency } from '../../context/CurrencyContext';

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
    deliver: 'Deliver',
};

export default function TradingPostCard({ post }) {
    const { formatRaw } = useCurrency();

    const {
        id,
        title,
        price,
        currency = 'PHP',
        condition,
        primary_image,
        video_url,
        seller_name,
        seller_avatar_url,
        location,
        fulfillment_method,
    } = post;

    return (
        <Link
            to={`/trading/post/${id}`}
            className="group block glass rounded-xl overflow-hidden hover:border-gold-400/40 border border-navy-400/20 transition-all duration-200 hover:shadow-lg hover:shadow-navy-950/40"
        >
            {/* Media */}
            <div className="relative aspect-[4/3] bg-navy-700 overflow-hidden">
                {primary_image ? (
                    <img
                        src={primary_image}
                        alt={title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        loading="lazy"
                    />
                ) : video_url ? (
                    <div className="w-full h-full flex items-center justify-center bg-navy-800">
                        <svg className="w-12 h-12 text-slate-muted" fill="currentColor" viewBox="0 0 24 24">
                            <path d="M8 5v14l11-7z" />
                        </svg>
                    </div>
                ) : (
                    <div className="w-full h-full flex items-center justify-center bg-navy-800">
                        <svg className="w-10 h-10 text-slate-muted" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909M3 21h18M3 3h18" />
                        </svg>
                    </div>
                )}

                {/* Fulfillment badge */}
                <div className="absolute top-2 right-2">
                    <Badge color="gray">{FULFILLMENT_LABELS[fulfillment_method] ?? fulfillment_method}</Badge>
                </div>
            </div>

            {/* Content */}
            <div className="p-3 space-y-2">
                {/* Title */}
                <h3 className="text-sm font-semibold text-slate-text line-clamp-2 leading-snug">{title}</h3>

                {/* Price + Condition */}
                <div className="flex items-center justify-between gap-2">
                    <span className="text-gold-300 font-bold text-base">{formatRaw(price, currency)}</span>
                    <Badge color={CONDITION_COLORS[condition] ?? 'gray'}>
                        {CONDITION_LABELS[condition] ?? condition}
                    </Badge>
                </div>

                {/* Seller + Location */}
                <div className="flex items-center gap-2 pt-1 border-t border-navy-400/20">
                    <Avatar src={seller_avatar_url} alt={seller_name} size="sm" />
                    <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-slate-text truncate">{seller_name}</p>
                        <p className="text-xs text-slate-muted truncate">{location}</p>
                    </div>
                </div>
            </div>
        </Link>
    );
}
