import { memo, useState } from 'react';

// ── Avatar ────────────────────────────────────────────────
// Displays user profile pictures with fallback to initials
// sizes: sm (32px) | md (48px) | lg (64px)

const sizeClasses = {
    sm: 'w-8 h-8 text-xs',
    md: 'w-12 h-12 text-sm',
    lg: 'w-16 h-16 text-base',
};

function Avatar({ src, alt = '', size = 'md', className = '' }) {
    const [imageError, setImageError] = useState(false);
    const [imageLoaded, setImageLoaded] = useState(false);

    const getInitials = (name) => {
        if (!name || !name.trim()) return '?';

        // Remove special characters and split by whitespace
        const cleanName = name.trim().replace(/[^a-zA-Z0-9\s]/g, '');
        const parts = cleanName.split(/\s+/).filter(part => part.length > 0);

        if (parts.length === 0) return '?';

        // Two or more words: first letter of first + first letter of last
        if (parts.length >= 2) {
            return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
        }

        // Single word: first two letters
        const word = parts[0];
        return word.length >= 2 ? word.slice(0, 2).toUpperCase() : word[0].toUpperCase();
    };

    const shouldShowImage = src && !imageError;

    return (
        <div
            className={`
            avatar-fallback
            relative inline-flex items-center justify-center 
            rounded-full overflow-hidden 
            border-2 border-gray-200 
            bg-gradient-to-br from-gray-100 to-gray-200
            flex-shrink-0
            ${sizeClasses[size] ?? sizeClasses.md}
            ${className}
          `}
            title={alt}
            role="img"
            aria-label={alt || 'User avatar'}
        >
            {shouldShowImage ? (
                <>
                    <img
                        src={src}
                        alt={alt}
                        className={`
              w-full h-full object-cover 
              transition-opacity duration-200
              ${imageLoaded ? 'opacity-100' : 'opacity-0'}
            `}
                        onLoad={() => setImageLoaded(true)}
                        onError={() => setImageError(true)}
                        loading="lazy"
                    />
                    {!imageLoaded && (
                        <div className="absolute inset-0 flex items-center justify-center">
                            <span className="font-semibold text-slate-text">
                                {getInitials(alt)}
                            </span>
                        </div>
                    )}
                </>
            ) : (
                <span className="font-semibold text-slate-text">
                    {getInitials(alt)}
                </span>
            )}
        </div>
    );
}

// Memoize to prevent unnecessary re-renders
export default memo(Avatar, (prevProps, nextProps) => {
    return prevProps.src === nextProps.src &&
        prevProps.alt === nextProps.alt &&
        prevProps.size === nextProps.size;
});
