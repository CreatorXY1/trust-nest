import { useCallback } from 'react';
import { useSellerTheme } from '../../components/layout/SellerLayout';

/* ============================================================
   Theme preview card
   ============================================================ */
function ThemeCard({ themeKey, label, isActive, onClick }) {
    return (
        <button
            type="button"
            className={`md-theme-option${isActive ? ' md-theme-option--active' : ''}`}
            onClick={() => onClick(themeKey)}
            aria-pressed={isActive}
            aria-label={`Switch to ${label}`}
        >
            <div className={`md-theme-option__preview md-theme-option__preview--${themeKey}`}>
                <div className="md-theme-option__preview-bar" />
                <div className="md-theme-option__preview-bar" />
                <div className="md-theme-option__preview-bar" />
            </div>
            <div className="md-theme-option__label">
                <span>{label}</span>
                <span className="md-theme-option__check" />
            </div>
        </button>
    );
}

/* ============================================================
   Section wrapper
   ============================================================ */
function Section({ title, description, children }) {
    return (
        <div className="md-appearance-section">
            <div className="md-appearance-section__header">
                <h2 className="md-appearance-section__title">{title}</h2>
                {description && (
                    <p className="md-appearance-section__subtitle">{description}</p>
                )}
            </div>
            <div className="md-appearance-section__body">{children}</div>
        </div>
    );
}

/* ============================================================
   Appearance Page
   ============================================================ */
export default function SellerAppearancePage() {
    const { theme, toggle, isDark } = useSellerTheme();

    /* Switch to a specific theme key */
    const switchTheme = useCallback(
        (key) => {
            if (key !== theme) toggle();
        },
        [theme, toggle]
    );

    return (
        <div className="md-appearance-page">
            {/* Page Header */}
            <div>
                <h1
                    style={{
                        fontFamily: 'var(--md-font-display)',
                        fontSize: '2rem',
                        fontWeight: 800,
                        letterSpacing: '-0.025em',
                        color: 'var(--sv-page-title-color)',
                        margin: 0,
                    }}
                >
                    Appearance
                </h1>
                <p
                    style={{
                        color: 'var(--md-text-secondary)',
                        fontSize: '0.875rem',
                        marginTop: '0.3rem',
                    }}
                >
                    Personalise the look of your seller portal. Changes apply instantly.
                </p>
            </div>

            {/* Theme selection */}
            <Section
                title="Color Theme"
                description="Choose between a dark interface or a light interface for the seller portal."
            >
                <div className="md-theme-option-grid">
                    <ThemeCard
                        themeKey="dark"
                        label="Dark"
                        isActive={theme === 'dark'}
                        onClick={switchTheme}
                    />
                    <ThemeCard
                        themeKey="light"
                        label="Light"
                        isActive={theme === 'light'}
                        onClick={switchTheme}
                    />
                </div>
            </Section>

            {/* Quick toggle */}
            <Section
                title="Quick Toggle"
                description="Instantly flip between dark and light without leaving the current page. Also available from the profile menu at the top right."
            >
                <div
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '1rem 1.25rem',
                        borderRadius: '1rem',
                        background: 'var(--sv-surface-soft)',
                        border: '1px solid var(--sv-border-dim)',
                    }}
                >
                    <div>
                        <p
                            style={{
                                margin: 0,
                                fontFamily: 'var(--md-font-display)',
                                fontWeight: 700,
                                fontSize: '0.9rem',
                                color: 'var(--md-text-primary)',
                            }}
                        >
                            {isDark ? '🌙 Dark Mode is active' : '☀️ Light Mode is active'}
                        </p>
                        <p
                            style={{
                                margin: '3px 0 0',
                                fontSize: '0.78rem',
                                color: 'var(--md-text-secondary)',
                            }}
                        >
                            Switch to {isDark ? 'light' : 'dark'} for a{' '}
                            {isDark ? 'brighter, cleaner' : 'deeper, low-glare'} experience.
                        </p>
                    </div>

                    <label className="md-theme-switch" style={{ flexShrink: 0 }}>
                        <input
                            type="checkbox"
                            checked={!isDark}
                            onChange={toggle}
                            aria-label="Toggle light/dark theme"
                        />
                        <span className="md-theme-switch__track" />
                    </label>
                </div>
            </Section>

            {/* Display info */}
            <Section
                title="About This Setting"
                description="Your preference is saved locally in your browser and remembered the next time you open the seller portal."
            >
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    {[
                        {
                            icon: 'ti-device-laptop',
                            label: 'Device Scope',
                            value: 'Applies to this browser / device only.',
                        },
                        {
                            icon: 'ti-refresh',
                            label: 'Persistence',
                            value: 'Survives page reloads and new sessions.',
                        },
                        {
                            icon: 'ti-eye',
                            label: 'Accessibility',
                            value: 'Light mode is recommended for bright environments.',
                        },
                    ].map(({ icon, label, value }) => (
                        <div
                            key={label}
                            className="md-density-row"
                        >
                            <div>
                                <p className="md-density-row__label">{label}</p>
                                <p className="md-density-row__desc">{value}</p>
                            </div>
                            <i
                                className={`ti ${icon}`}
                                style={{
                                    fontSize: '1.25rem',
                                    color: 'var(--md-text-secondary)',
                                    flexShrink: 0,
                                }}
                            />
                        </div>
                    ))}
                </div>
            </Section>
        </div>
    );
}