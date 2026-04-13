import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { tradingAPI } from '../../services/api';
import TradingPostForm from '../../components/trading/TradingPostForm';
import Spinner from '../../components/ui/Spinner';

export default function TradingPostingPage() {
    const { id: postId } = useParams();
    const navigate = useNavigate();
    const isEditMode = !!postId;

    const [initialData, setInitialData] = useState(null);
    const [loading, setLoading] = useState(isEditMode);
    const [loadError, setLoadError] = useState('');

    useEffect(() => {
        if (!isEditMode) return;
        setLoading(true);
        tradingAPI.getPost(postId)
            .then((data) => {
                const post = data?.post ?? data;
                setInitialData(post);
            })
            .catch((err) => {
                setLoadError(err?.message ?? 'Failed to load post.');
            })
            .finally(() => setLoading(false));
    }, [postId, isEditMode]);

    async function handleSubmit(payload) {
        if (isEditMode) {
            await tradingAPI.updatePost(postId, payload);
            navigate(`/trading/post/${postId}`);
        } else {
            const result = await tradingAPI.createPost(payload);
            const newId = result?.post?.id ?? result?.id;
            navigate(newId ? `/trading/post/${newId}` : '/trading');
        }
    }

    if (loading) {
        return (
            <div className="flex items-center justify-center min-h-[40vh]">
                <Spinner />
            </div>
        );
    }

    if (loadError) {
        return (
            <div className="max-w-2xl mx-auto px-4 py-12 text-center">
                <p className="text-red-400 text-sm">{loadError}</p>
            </div>
        );
    }

    return (
        <div className="max-w-2xl mx-auto px-4 py-8">
            <div className="mb-6">
                <h1 className="text-2xl font-bold font-display text-slate-text">
                    {isEditMode ? 'Edit Listing' : 'Post a Listing'}
                </h1>
                <p className="text-sm text-slate-muted mt-1">
                    {isEditMode ? 'Update your trading post details.' : 'List your used home essential item for sale or trade.'}
                </p>
            </div>

            <div className="glass rounded-xl p-6">
                <TradingPostForm
                    initialData={initialData ?? {}}
                    onSubmit={handleSubmit}
                    submitLabel={isEditMode ? 'Save Changes' : 'Publish Listing'}
                />
            </div>
        </div>
    );
}
