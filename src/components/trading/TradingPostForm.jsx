import { useState, useRef } from 'react';
import Button from '../ui/Button';
import { useAuth } from '../../context/AuthContext';
import { tradingAPI } from '../../services/api';

const TRADING_PERMITTED_CATEGORIES = [
    'Furniture',
    'Appliances',
    'Kitchenware',
    'Bedding & Linens',
    'Lighting',
    'Storage & Organization',
    'Home Décor',
    'Bathroom Essentials',
    'Garden & Outdoor',
];

const CONDITION_OPTIONS = [
    { value: 'like_new', label: 'Like New' },
    { value: 'good', label: 'Good' },
    { value: 'fair', label: 'Fair' },
    { value: 'poor', label: 'Poor' },
];

const FULFILLMENT_OPTIONS = [
    { value: 'meetup', label: 'Meetup' },
    { value: 'deliver', label: "Deliver to Buyer's Location" },
];

const PAYMENT_OPTIONS = [
    { value: 'cash_on_meetup', label: 'Cash on Meetup' },
    { value: 'online_escrow', label: 'Online Escrow' },
];

const REQUIRED_FIELDS = ['title', 'description', 'category', 'condition', 'price', 'fulfillment_method', 'payment_method', 'location'];

function FieldError({ message }) {
    if (!message) return null;
    return <p className="text-xs text-red-400 mt-1">{message}</p>;
}

export default function TradingPostForm({ initialData = {}, onSubmit, submitLabel = 'Publish Listing' }) {
    const { user } = useAuth();

    const [form, setForm] = useState({
        title: initialData.title ?? '',
        description: initialData.description ?? '',
        brand: initialData.brand ?? '',
        category: initialData.category ?? '',
        condition: initialData.condition ?? '',
        price: initialData.price ?? '',
        fulfillment_method: initialData.fulfillment_method ?? '',
        payment_method: initialData.payment_method ?? '',
        location: initialData.location ?? '',
        is_trade_open: initialData.is_trade_open ?? false,
    });

    const [photos, setPhotos] = useState(initialData.images ?? []);   // existing URLs
    const [photoFiles, setPhotoFiles] = useState([]);                  // new File objects
    const [videoFile, setVideoFile] = useState(null);
    const [videoUrl, setVideoUrl] = useState(initialData.video_url ?? null);

    const [errors, setErrors] = useState({});
    const [uploading, setUploading] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState('');

    const photoInputRef = useRef(null);
    const videoInputRef = useRef(null);

    const totalPhotos = photos.length + photoFiles.length;

    function set(field, value) {
        setForm((prev) => ({ ...prev, [field]: value }));
        setErrors((prev) => ({ ...prev, [field]: '' }));
    }

    function validate() {
        const errs = {};
        REQUIRED_FIELDS.forEach((f) => {
            if (!form[f] || String(form[f]).trim() === '') errs[f] = 'This field is required.';
        });
        if (totalPhotos === 0 && !videoUrl && !videoFile) {
            errs.media = 'At least one photo or video is required.';
        }
        if (totalPhotos > 10) {
            errs.media = 'You can upload a maximum of 10 photos.';
        }
        if (form.price && (isNaN(Number(form.price)) || Number(form.price) < 0)) {
            errs.price = 'Price must be a valid non-negative number.';
        }
        return errs;
    }

    function handlePhotoChange(e) {
        const files = Array.from(e.target.files ?? []);
        const remaining = 10 - photos.length - photoFiles.length;
        const toAdd = files.slice(0, remaining);
        if (files.length > remaining) {
            setErrors((prev) => ({ ...prev, media: `You can only add ${remaining} more photo(s).` }));
        } else {
            setErrors((prev) => ({ ...prev, media: '' }));
        }
        setPhotoFiles((prev) => [...prev, ...toAdd]);
        e.target.value = '';
    }

    function handleVideoChange(e) {
        const file = e.target.files?.[0];
        if (!file) return;
        if (file.size > 100 * 1024 * 1024) {
            setErrors((prev) => ({ ...prev, video: 'Video must be under 100 MB.' }));
            return;
        }
        setErrors((prev) => ({ ...prev, video: '' }));
        setVideoFile(file);
        e.target.value = '';
    }

    function removeExistingPhoto(url) {
        setPhotos((prev) => prev.filter((u) => u !== url));
    }

    function removeNewPhoto(idx) {
        setPhotoFiles((prev) => prev.filter((_, i) => i !== idx));
    }

    function removeVideo() {
        setVideoFile(null);
        setVideoUrl(null);
    }

    async function handleSubmit(e) {
        e.preventDefault();
        const errs = validate();
        if (Object.keys(errs).length > 0) {
            setErrors(errs);
            return;
        }

        setSubmitting(true);
        setSubmitError('');

        try {
            let uploadedPhotoUrls = [...photos];
            let uploadedVideoUrl = videoUrl;

            // Upload new media files
            const filesToUpload = [...photoFiles, ...(videoFile ? [videoFile] : [])];
            if (filesToUpload.length > 0) {
                setUploading(true);
                const result = await tradingAPI.uploadPostMedia(filesToUpload);
                setUploading(false);
                const urls = result?.urls ?? result ?? [];
                const photoCount = photoFiles.length;
                uploadedPhotoUrls = [...uploadedPhotoUrls, ...urls.slice(0, photoCount)];
                if (videoFile) uploadedVideoUrl = urls[photoCount] ?? null;
            }

            const payload = {
                ...form,
                price: Number(form.price),
                images: uploadedPhotoUrls,
                video_url: uploadedVideoUrl,
            };

            await onSubmit(payload);
        } catch (err) {
            setSubmitError(err?.message ?? 'Something went wrong. Please try again.');
        } finally {
            setSubmitting(false);
            setUploading(false);
        }
    }

    const hasProfilePhoto = !!user?.avatar_url;

    return (
        <form onSubmit={handleSubmit} className="space-y-6">
            {/* Profile photo notice */}
            {!hasProfilePhoto && (
                <div className="flex items-start gap-3 p-4 rounded-xl bg-orange-400/10 border border-orange-400/30">
                    <svg className="w-5 h-5 text-orange-400 flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
                    </svg>
                    <div>
                        <p className="text-sm font-medium text-orange-400">Profile photo required</p>
                        <p className="text-xs text-slate-muted mt-0.5">
                            You must upload a real-face profile photo before posting a listing. Avatars, cartoons, or non-human images are not accepted.
                        </p>
                    </div>
                </div>
            )}

            {/* Title */}
            <div>
                <label className="block text-sm font-medium text-slate-text mb-1.5">Item Title <span className="text-red-400">*</span></label>
                <input
                    type="text"
                    value={form.title}
                    onChange={(e) => set('title', e.target.value)}
                    placeholder="e.g. Wooden Dining Table"
                    className="w-full px-4 py-2.5 rounded-xl bg-navy-700 border border-navy-400/30 text-slate-text placeholder:text-slate-muted focus:outline-none focus:border-gold-400/60 text-sm"
                />
                <FieldError message={errors.title} />
            </div>

            {/* Description */}
            <div>
                <label className="block text-sm font-medium text-slate-text mb-1.5">Description <span className="text-red-400">*</span></label>
                <textarea
                    value={form.description}
                    onChange={(e) => set('description', e.target.value)}
                    placeholder="Describe the item's condition, history, dimensions, etc."
                    rows={4}
                    className="w-full px-4 py-2.5 rounded-xl bg-navy-700 border border-navy-400/30 text-slate-text placeholder:text-slate-muted focus:outline-none focus:border-gold-400/60 text-sm resize-none"
                />
                <FieldError message={errors.description} />
            </div>

            {/* Brand */}
            <div>
                <label className="block text-sm font-medium text-slate-text mb-1.5">Brand</label>
                <input
                    type="text"
                    value={form.brand}
                    onChange={(e) => set('brand', e.target.value)}
                    placeholder="e.g. IKEA, Samsung (optional)"
                    className="w-full px-4 py-2.5 rounded-xl bg-navy-700 border border-navy-400/30 text-slate-text placeholder:text-slate-muted focus:outline-none focus:border-gold-400/60 text-sm"
                />
            </div>

            {/* Category + Condition row */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                    <label className="block text-sm font-medium text-slate-text mb-1.5">Category <span className="text-red-400">*</span></label>
                    <select
                        value={form.category}
                        onChange={(e) => set('category', e.target.value)}
                        className="w-full px-4 py-2.5 rounded-xl bg-navy-700 border border-navy-400/30 text-slate-text focus:outline-none focus:border-gold-400/60 text-sm"
                    >
                        <option value="">Select category</option>
                        {TRADING_PERMITTED_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>{cat}</option>
                        ))}
                    </select>
                    <FieldError message={errors.category} />
                </div>

                <div>
                    <label className="block text-sm font-medium text-slate-text mb-1.5">Condition <span className="text-red-400">*</span></label>
                    <select
                        value={form.condition}
                        onChange={(e) => set('condition', e.target.value)}
                        className="w-full px-4 py-2.5 rounded-xl bg-navy-700 border border-navy-400/30 text-slate-text focus:outline-none focus:border-gold-400/60 text-sm"
                    >
                        <option value="">Select condition</option>
                        {CONDITION_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                    </select>
                    <FieldError message={errors.condition} />
                </div>
            </div>

            {/* Price + Location row */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                    <label className="block text-sm font-medium text-slate-text mb-1.5">Price (PHP) <span className="text-red-400">*</span></label>
                    <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={form.price}
                        onChange={(e) => set('price', e.target.value)}
                        placeholder="0.00"
                        className="w-full px-4 py-2.5 rounded-xl bg-navy-700 border border-navy-400/30 text-slate-text placeholder:text-slate-muted focus:outline-none focus:border-gold-400/60 text-sm"
                    />
                    <FieldError message={errors.price} />
                </div>

                <div>
                    <label className="block text-sm font-medium text-slate-text mb-1.5">Location <span className="text-red-400">*</span></label>
                    <input
                        type="text"
                        value={form.location}
                        onChange={(e) => set('location', e.target.value)}
                        placeholder="e.g. Quezon City"
                        className="w-full px-4 py-2.5 rounded-xl bg-navy-700 border border-navy-400/30 text-slate-text placeholder:text-slate-muted focus:outline-none focus:border-gold-400/60 text-sm"
                    />
                    <FieldError message={errors.location} />
                </div>
            </div>

            {/* Fulfillment method */}
            <div>
                <label className="block text-sm font-medium text-slate-text mb-2">Fulfillment Method <span className="text-red-400">*</span></label>
                <div className="flex flex-col sm:flex-row gap-3">
                    {FULFILLMENT_OPTIONS.map((opt) => (
                        <label
                            key={opt.value}
                            className={`flex items-center gap-3 flex-1 p-3 rounded-xl border cursor-pointer transition-colors ${form.fulfillment_method === opt.value
                                    ? 'border-gold-400/60 bg-gold-400/10'
                                    : 'border-navy-400/30 bg-navy-700 hover:border-navy-300/50'
                                }`}
                        >
                            <input
                                type="radio"
                                name="fulfillment_method"
                                value={opt.value}
                                checked={form.fulfillment_method === opt.value}
                                onChange={() => set('fulfillment_method', opt.value)}
                                className="accent-gold-400"
                            />
                            <span className="text-sm text-slate-text">{opt.label}</span>
                        </label>
                    ))}
                </div>
                <FieldError message={errors.fulfillment_method} />
            </div>

            {/* Payment method */}
            <div>
                <label className="block text-sm font-medium text-slate-text mb-2">Payment Method <span className="text-red-400">*</span></label>
                <div className="flex flex-col sm:flex-row gap-3">
                    {PAYMENT_OPTIONS.map((opt) => (
                        <label
                            key={opt.value}
                            className={`flex items-center gap-3 flex-1 p-3 rounded-xl border cursor-pointer transition-colors ${form.payment_method === opt.value
                                    ? 'border-gold-400/60 bg-gold-400/10'
                                    : 'border-navy-400/30 bg-navy-700 hover:border-navy-300/50'
                                }`}
                        >
                            <input
                                type="radio"
                                name="payment_method"
                                value={opt.value}
                                checked={form.payment_method === opt.value}
                                onChange={() => set('payment_method', opt.value)}
                                className="accent-gold-400"
                            />
                            <span className="text-sm text-slate-text">{opt.label}</span>
                        </label>
                    ))}
                </div>
                <FieldError message={errors.payment_method} />
            </div>

            {/* Trade toggle */}
            <div className="flex items-center justify-between p-4 rounded-xl bg-navy-700 border border-navy-400/30">
                <div>
                    <p className="text-sm font-medium text-slate-text">Open to Trade</p>
                    <p className="text-xs text-slate-muted mt-0.5">Allow buyers to propose item-for-item trades</p>
                </div>
                <button
                    type="button"
                    onClick={() => set('is_trade_open', !form.is_trade_open)}
                    className={`relative w-11 h-6 rounded-full transition-colors ${form.is_trade_open ? 'bg-gold-400' : 'bg-navy-500'}`}
                >
                    <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform ${form.is_trade_open ? 'translate-x-5' : 'translate-x-0'}`} />
                </button>
            </div>

            {/* Media upload */}
            <div>
                <label className="block text-sm font-medium text-slate-text mb-2">
                    Photos <span className="text-red-400">*</span>
                    <span className="text-slate-muted font-normal ml-1">({totalPhotos}/10)</span>
                </label>

                {/* Photo grid */}
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 mb-3">
                    {/* Existing photo URLs */}
                    {photos.map((url) => (
                        <div key={url} className="relative aspect-square rounded-lg overflow-hidden bg-navy-700 group">
                            <img src={url} alt="" className="w-full h-full object-cover" />
                            <button
                                type="button"
                                onClick={() => removeExistingPhoto(url)}
                                className="absolute top-1 right-1 w-5 h-5 rounded-full bg-red-500 text-white text-xs flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                            >×</button>
                        </div>
                    ))}

                    {/* New photo files */}
                    {photoFiles.map((file, idx) => (
                        <div key={idx} className="relative aspect-square rounded-lg overflow-hidden bg-navy-700 group">
                            <img src={URL.createObjectURL(file)} alt="" className="w-full h-full object-cover" />
                            <button
                                type="button"
                                onClick={() => removeNewPhoto(idx)}
                                className="absolute top-1 right-1 w-5 h-5 rounded-full bg-red-500 text-white text-xs flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                            >×</button>
                        </div>
                    ))}

                    {/* Add photo button */}
                    {totalPhotos < 10 && (
                        <button
                            type="button"
                            onClick={() => photoInputRef.current?.click()}
                            className="aspect-square rounded-lg border-2 border-dashed border-navy-400/40 hover:border-gold-400/50 flex items-center justify-center text-slate-muted hover:text-gold-400 transition-colors"
                        >
                            <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                            </svg>
                        </button>
                    )}
                </div>

                <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    className="hidden"
                    onChange={handlePhotoChange}
                />
                <FieldError message={errors.media} />

                {/* Video slot */}
                <div className="mt-3">
                    <label className="block text-sm font-medium text-slate-text mb-2">
                        Video <span className="text-slate-muted font-normal">(optional, max 100 MB)</span>
                    </label>
                    {videoFile || videoUrl ? (
                        <div className="flex items-center gap-3 p-3 rounded-xl bg-navy-700 border border-navy-400/30">
                            <svg className="w-8 h-8 text-gold-400 flex-shrink-0" fill="currentColor" viewBox="0 0 24 24">
                                <path d="M8 5v14l11-7z" />
                            </svg>
                            <span className="text-sm text-slate-text flex-1 truncate">
                                {videoFile ? videoFile.name : 'Existing video'}
                            </span>
                            <button type="button" onClick={removeVideo} className="text-red-400 hover:text-red-300 text-sm">Remove</button>
                        </div>
                    ) : (
                        <button
                            type="button"
                            onClick={() => videoInputRef.current?.click()}
                            className="w-full p-4 rounded-xl border-2 border-dashed border-navy-400/40 hover:border-gold-400/50 flex items-center justify-center gap-2 text-slate-muted hover:text-gold-400 transition-colors text-sm"
                        >
                            <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 10.5l4.72-4.72a.75.75 0 011.28.53v11.38a.75.75 0 01-1.28.53l-4.72-4.72M4.5 18.75h9a2.25 2.25 0 002.25-2.25v-9a2.25 2.25 0 00-2.25-2.25h-9A2.25 2.25 0 002.25 7.5v9a2.25 2.25 0 002.25 2.25z" />
                            </svg>
                            Add video
                        </button>
                    )}
                    <input
                        ref={videoInputRef}
                        type="file"
                        accept="video/mp4,video/quicktime"
                        className="hidden"
                        onChange={handleVideoChange}
                    />
                    <FieldError message={errors.video} />
                </div>
            </div>

            {/* Submit error */}
            {submitError && (
                <div className="p-3 rounded-xl bg-red-400/10 border border-red-400/30 text-sm text-red-400">
                    {submitError}
                </div>
            )}

            <Button
                type="submit"
                fullWidth
                loading={submitting || uploading}
                disabled={!hasProfilePhoto}
            >
                {uploading ? 'Uploading media…' : submitting ? 'Publishing…' : submitLabel}
            </Button>
        </form>
    );
}
