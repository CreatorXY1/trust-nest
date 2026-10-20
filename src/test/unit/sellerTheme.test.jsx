import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SellerThemeProvider, useSellerTheme } from '../../components/layout/SellerLayout';

function ThemeProbe() {
  const { theme, themePreference, setTheme, toggle } = useSellerTheme();
  return (
    <div data-testid="seller-shell" data-theme={theme} data-theme-preference={themePreference}>
      <button type="button" onClick={() => setTheme('light')}>Light</button>
      <button type="button" onClick={() => setTheme('dark')}>Dark</button>
      <button type="button" onClick={() => setTheme('system')}>System</button>
      <button type="button" onClick={toggle}>Toggle</button>
    </div>
  );
}

function createMediaPreference(matches = false) {
  const listeners = new Set();
  const media = {
    matches,
    addEventListener: vi.fn((_event, listener) => listeners.add(listener)),
    removeEventListener: vi.fn((_event, listener) => listeners.delete(listener)),
    addListener: vi.fn((listener) => listeners.add(listener)),
    removeListener: vi.fn((listener) => listeners.delete(listener)),
  };
  return {
    media,
    change(nextMatches) {
      media.matches = nextMatches;
      listeners.forEach((listener) => listener({ matches: nextMatches }));
    },
  };
}

function renderTheme() {
  return render(<SellerThemeProvider><ThemeProbe /></SellerThemeProvider>);
}

describe('Seller Portal theme preference', () => {
  beforeEach(() => {
    localStorage.clear();
    const preference = createMediaPreference(false);
    window.matchMedia = vi.fn(() => preference.media);
    window.__sellerThemeMedia = preference;
  });

  it('persists explicit Light and Dark choices under the seller-only key', async () => {
    renderTheme();

    fireEvent.click(screen.getByRole('button', { name: 'Light' }));
    expect(screen.getByTestId('seller-shell')).toHaveAttribute('data-theme', 'light');
    await waitFor(() => expect(localStorage.getItem('seller-theme')).toBe('light'));

    fireEvent.click(screen.getByRole('button', { name: 'Dark' }));
    expect(screen.getByTestId('seller-shell')).toHaveAttribute('data-theme', 'dark');
    await waitFor(() => expect(localStorage.getItem('seller-theme')).toBe('dark'));
  });

  it('restores the saved preference after the theme provider remounts', async () => {
    const { unmount } = renderTheme();
    fireEvent.click(screen.getByRole('button', { name: 'Light' }));
    await waitFor(() => expect(localStorage.getItem('seller-theme')).toBe('light'));

    unmount();
    renderTheme();
    expect(screen.getByTestId('seller-shell')).toHaveAttribute('data-theme', 'light');
    expect(screen.getByTestId('seller-shell')).toHaveAttribute('data-theme-preference', 'light');
  });

  it('uses and tracks the operating system preference in System mode', async () => {
    localStorage.setItem('seller-theme', 'system');
    window.__sellerThemeMedia = createMediaPreference(true);
    window.matchMedia = vi.fn(() => window.__sellerThemeMedia.media);
    renderTheme();

    expect(screen.getByTestId('seller-shell')).toHaveAttribute('data-theme', 'light');
    expect(screen.getByTestId('seller-shell')).toHaveAttribute('data-theme-preference', 'system');

    act(() => window.__sellerThemeMedia.change(false));
    expect(screen.getByTestId('seller-shell')).toHaveAttribute('data-theme', 'dark');
    await waitFor(() => expect(localStorage.getItem('seller-theme')).toBe('system'));

    act(() => window.__sellerThemeMedia.change(true));
    expect(screen.getByTestId('seller-shell')).toHaveAttribute('data-theme', 'light');
  });

  it('lets the header toggle leave System mode for an explicit preference', () => {
    localStorage.setItem('seller-theme', 'system');
    renderTheme();

    fireEvent.click(screen.getByRole('button', { name: 'Toggle' }));
    expect(screen.getByTestId('seller-shell')).toHaveAttribute('data-theme-preference', 'light');
    expect(screen.getByTestId('seller-shell')).toHaveAttribute('data-theme', 'light');
  });
});
