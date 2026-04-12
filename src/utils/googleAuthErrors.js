/**
 * Google Authentication Error Types and Utilities
 * Provides standardized error handling for Google OAuth integration
 */

// Error type constants
export const GOOGLE_AUTH_ERROR_TYPES = {
    OAUTH_CANCELLED: 'OAUTH_CANCELLED',
    OAUTH_CONFIG_ERROR: 'OAUTH_CONFIG_ERROR',
    GOOGLE_SERVICE_ERROR: 'GOOGLE_SERVICE_ERROR',
    NETWORK_ERROR: 'NETWORK_ERROR',
    PORTAL_ACCESS_ERROR: 'PORTAL_ACCESS_ERROR',
    ACCOUNT_CONFLICT: 'ACCOUNT_CONFLICT',
    SESSION_ERROR: 'SESSION_ERROR',
    PROFILE_DATA_ERROR: 'PROFILE_DATA_ERROR',
    DATABASE_ERROR: 'DATABASE_ERROR',
    UNKNOWN_ERROR: 'UNKNOWN_ERROR',
};

/**
 * Creates standardized error details object.
 * @param {string} type - Error type from GOOGLE_AUTH_ERROR_TYPES
 * @param {string} source - Source of the error (e.g., 'email_login', 'oauth_callback')
 * @param {string|null} rawMessage - The raw/technical error message for logging
 * @param {boolean} retryable - Whether the error is retryable
 * @param {string|null} suggestedPortal - Suggested portal for portal access errors
 * @param {Object|null} context - Additional context for logging/debugging
 */
export function createErrorDetails(type, source, rawMessage = null, retryable = false, suggestedPortal = null, context = null) {
    return {
        type,
        source,
        rawMessage,
        retryable,
        suggestedPortal,
        context,
        timestamp: new Date(),
    };
}

/**
 * Gets user-friendly display information for an error.
 * @param {Object} errorDetails - Structured error details from createErrorDetails
 * @param {string} [fallbackMessage] - Optional fallback message if errorDetails has no rawMessage
 * @returns {Object} Display info: { message, helpText, severity, retryable, showPortalSuggestion, suggestedPortal }
 */
export function getErrorDisplayInfo(errorDetails, fallbackMessage) {
    const type = errorDetails?.type ?? null;
    const retryable = errorDetails?.retryable ?? false;
    const suggestedPortal = errorDetails?.suggestedPortal ?? null;
    const rawMessage = errorDetails?.rawMessage ?? fallbackMessage ?? null;

    let message = '';
    let helpText = '';
    let severity = 'error';
    let showPortalSuggestion = false;

    switch (type) {
        case GOOGLE_AUTH_ERROR_TYPES.OAUTH_CANCELLED:
            message = 'Google sign-in was cancelled.';
            helpText = 'You can try signing in with Google again, or use your email and password instead.';
            severity = 'warning';
            break;

        case GOOGLE_AUTH_ERROR_TYPES.NETWORK_ERROR:
            message = 'Unable to connect to Google services.';
            helpText = 'Please check your internet connection and try again.';
            severity = 'error';
            break;

        case GOOGLE_AUTH_ERROR_TYPES.PORTAL_ACCESS_ERROR:
            message = 'This account belongs to a different portal.';
            helpText = suggestedPortal
                ? `Please sign in using the ${suggestedPortal} portal instead.`
                : 'Please use the correct portal for your account type.';
            severity = 'warning';
            showPortalSuggestion = !!suggestedPortal;
            break;

        case GOOGLE_AUTH_ERROR_TYPES.ACCOUNT_CONFLICT:
            message = 'There was an issue linking your Google account.';
            helpText = 'Please contact support for assistance with your account.';
            severity = 'error';
            break;

        case GOOGLE_AUTH_ERROR_TYPES.GOOGLE_SERVICE_ERROR:
            message = 'Google authentication service is temporarily unavailable.';
            helpText = 'Please try again in a few minutes, or use email and password to sign in.';
            severity = 'error';
            break;

        case GOOGLE_AUTH_ERROR_TYPES.OAUTH_CONFIG_ERROR:
            message = 'Authentication configuration error.';
            helpText = 'Please contact support if this problem persists.';
            severity = 'error';
            break;

        case GOOGLE_AUTH_ERROR_TYPES.SESSION_ERROR:
            message = 'Authentication session expired.';
            helpText = 'Please try signing in again.';
            severity = 'warning';
            break;

        case GOOGLE_AUTH_ERROR_TYPES.PROFILE_DATA_ERROR:
            message = 'Unable to retrieve your Google profile information.';
            helpText = 'Please try again or use email and password to sign in.';
            severity = 'error';
            break;

        case GOOGLE_AUTH_ERROR_TYPES.DATABASE_ERROR:
            message = 'A server error occurred during authentication.';
            helpText = 'Please try again later or contact support if the problem persists.';
            severity = 'error';
            break;

        default:
            message = rawMessage || 'Authentication failed.';
            helpText = retryable
                ? 'Please try again or use email and password to sign in.'
                : 'Please contact support if the problem persists.';
            severity = 'error';
    }

    return {
        message,
        helpText,
        severity,
        retryable,
        showPortalSuggestion,
        suggestedPortal,
    };
}

/**
 * Returns Tailwind CSS classes for an error severity level.
 * @param {'error'|'warning'|'info'} severity
 * @returns {string} CSS class string
 */
export function getErrorSeverityClasses(severity) {
    switch (severity) {
        case 'warning':
            return 'rounded-lg border border-yellow-400/40 bg-yellow-900/20 text-yellow-200 px-4 py-3 text-sm';
        case 'info':
            return 'rounded-lg border border-blue-400/40 bg-blue-900/20 text-blue-200 px-4 py-3 text-sm';
        case 'error':
        default:
            return 'rounded-lg border border-red-400/40 bg-red-900/20 text-red-300 px-4 py-3 text-sm';
    }
}

/**
 * Determines if an error type is retryable.
 * @param {string} errorType
 * @returns {boolean}
 */
export function isRetryableError(errorType) {
    const retryableTypes = [
        GOOGLE_AUTH_ERROR_TYPES.NETWORK_ERROR,
        GOOGLE_AUTH_ERROR_TYPES.GOOGLE_SERVICE_ERROR,
        GOOGLE_AUTH_ERROR_TYPES.OAUTH_CANCELLED,
        GOOGLE_AUTH_ERROR_TYPES.SESSION_ERROR,
    ];
    return retryableTypes.includes(errorType);
}
