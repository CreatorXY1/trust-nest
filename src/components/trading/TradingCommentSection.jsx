import { useState } from 'react';
import Avatar from '../ui/Avatar';
import Button from '../ui/Button';
import { useAuth } from '../../context/AuthContext';
import { tradingAPI } from '../../services/api';

function formatTimestamp(dateStr) {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
}

function CommentContent({ content }) {
    const [expanded, setExpanded] = useState(false);
    const isLong = content.length > 50;
    const preview = isLong && !expanded ? content.slice(0, 50) : content;

    return (
        <span className="text-sm text-slate-text">
            {preview}
            {isLong && !expanded && '…'}
            {isLong && (
                <button
                    type="button"
                    onClick={() => setExpanded((v) => !v)}
                    className="ml-1 text-gold-400 hover:text-gold-300 text-xs font-medium"
                >
                    {expanded ? 'Show less' : 'Read more'}
                </button>
            )}
        </span>
    );
}

function CommentItem({ comment, postId, isSeller, onReplyAdded }) {
    const { user } = useAuth();
    const [showReplyForm, setShowReplyForm] = useState(false);
    const [replyText, setReplyText] = useState('');
    const [replyError, setReplyError] = useState('');
    const [submitting, setSubmitting] = useState(false);

    async function handleReply(e) {
        e.preventDefault();
        if (!replyText.trim()) {
            setReplyError('Reply cannot be empty.');
            return;
        }
        setSubmitting(true);
        setReplyError('');
        try {
            const result = await tradingAPI.replyComment(postId, comment.id, replyText.trim());
            onReplyAdded?.(comment.id, result?.comment ?? result);
            setReplyText('');
            setShowReplyForm(false);
        } catch (err) {
            setReplyError(err?.message ?? 'Failed to post reply.');
        } finally {
            setSubmitting(false);
        }
    }

    return (
        <div className="flex gap-3">
            <Avatar src={comment.author_avatar_url} alt={comment.author_name} size="sm" />
            <div className="flex-1 min-w-0">
                <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-slate-text">{comment.author_name}</span>
                    <span className="text-xs text-slate-muted">{formatTimestamp(comment.created_at)}</span>
                </div>
                <CommentContent content={comment.content} />

                {/* Reply button — only seller can reply */}
                {isSeller && user && (
                    <button
                        type="button"
                        onClick={() => setShowReplyForm((v) => !v)}
                        className="mt-1 text-xs text-gold-400 hover:text-gold-300"
                    >
                        {showReplyForm ? 'Cancel' : 'Reply'}
                    </button>
                )}

                {showReplyForm && (
                    <form onSubmit={handleReply} className="mt-2 flex gap-2">
                        <input
                            type="text"
                            value={replyText}
                            onChange={(e) => { setReplyText(e.target.value); setReplyError(''); }}
                            placeholder="Write a reply…"
                            className="flex-1 px-3 py-1.5 rounded-lg bg-navy-700 border border-navy-400/30 text-sm text-slate-text placeholder:text-slate-muted focus:outline-none focus:border-gold-400/60"
                        />
                        <Button type="submit" size="sm" loading={submitting}>Post</Button>
                    </form>
                )}
                {replyError && <p className="text-xs text-red-400 mt-1">{replyError}</p>}

                {/* Nested replies */}
                {comment.replies?.length > 0 && (
                    <div className="mt-3 pl-4 border-l-2 border-navy-400/30 space-y-3">
                        {comment.replies.map((reply) => (
                            <div key={reply.id} className="flex gap-2">
                                <Avatar src={reply.author_avatar_url} alt={reply.author_name} size="sm" />
                                <div className="flex-1 min-w-0">
                                    <div className="flex items-baseline gap-2 flex-wrap">
                                        <span className="text-sm font-semibold text-slate-text">{reply.author_name}</span>
                                        <span className="text-xs text-slate-muted">{formatTimestamp(reply.created_at)}</span>
                                    </div>
                                    <CommentContent content={reply.content} />
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}

export default function TradingCommentSection({ postId, sellerId, initialComments = [] }) {
    const { user, isAuthenticated } = useAuth();
    const isSeller = user?.id === sellerId;

    // Sort ascending by created_at
    const [comments, setComments] = useState(
        [...initialComments].sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
    );

    const [commentText, setCommentText] = useState('');
    const [commentError, setCommentError] = useState('');
    const [submitting, setSubmitting] = useState(false);

    async function handleSubmit(e) {
        e.preventDefault();
        if (!commentText.trim()) {
            setCommentError('Comment cannot be empty.');
            return;
        }
        setSubmitting(true);
        setCommentError('');
        try {
            const result = await tradingAPI.addComment(postId, commentText.trim());
            const newComment = result?.comment ?? result;
            setComments((prev) => [...prev, { ...newComment, replies: [] }]);
            setCommentText('');
        } catch (err) {
            setCommentError(err?.message ?? 'Failed to post comment.');
        } finally {
            setSubmitting(false);
        }
    }

    function handleReplyAdded(commentId, reply) {
        setComments((prev) =>
            prev.map((c) =>
                c.id === commentId
                    ? { ...c, replies: [...(c.replies ?? []), reply] }
                    : c
            )
        );
    }

    return (
        <div className="space-y-6">
            <h3 className="text-base font-semibold text-slate-text">
                Comments {comments.length > 0 && <span className="text-slate-muted font-normal">({comments.length})</span>}
            </h3>

            {/* Comment list */}
            {comments.length === 0 ? (
                <p className="text-sm text-slate-muted">No comments yet. Be the first to ask!</p>
            ) : (
                <div className="space-y-5">
                    {comments.map((comment) => (
                        <CommentItem
                            key={comment.id}
                            comment={comment}
                            postId={postId}
                            isSeller={isSeller}
                            onReplyAdded={handleReplyAdded}
                        />
                    ))}
                </div>
            )}

            {/* Comment input */}
            {isAuthenticated ? (
                <form onSubmit={handleSubmit} className="flex gap-3 items-start pt-2 border-t border-navy-400/20">
                    <Avatar src={user?.avatar_url} alt={user?.full_name ?? user?.email} size="sm" />
                    <div className="flex-1">
                        <textarea
                            value={commentText}
                            onChange={(e) => { setCommentText(e.target.value); setCommentError(''); }}
                            placeholder="Ask a question or leave a comment…"
                            rows={2}
                            className="w-full px-3 py-2 rounded-xl bg-navy-700 border border-navy-400/30 text-sm text-slate-text placeholder:text-slate-muted focus:outline-none focus:border-gold-400/60 resize-none"
                        />
                        {commentError && <p className="text-xs text-red-400 mt-1">{commentError}</p>}
                        <div className="flex justify-end mt-2">
                            <Button type="submit" size="sm" loading={submitting}>Post Comment</Button>
                        </div>
                    </div>
                </form>
            ) : (
                <div className="pt-2 border-t border-navy-400/20">
                    <p className="text-sm text-slate-muted">
                        <a href="/login?portal=buyer" className="text-gold-400 hover:text-gold-300">Sign in</a> to leave a comment.
                    </p>
                </div>
            )}
        </div>
    );
}
