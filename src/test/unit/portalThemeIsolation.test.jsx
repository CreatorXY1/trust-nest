import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { ThemeProvider, useTheme } from '../../context/ThemeContext';
import { StoreHubThemeProvider, useStoreHubTheme } from '../../context/StoreHubThemeContext';

function BuyerThemeProbe() {
  const { theme, toggleTheme } = useTheme();
  return <button type="button" onClick={toggleTheme}>Buyer theme: {theme}</button>;
}

function StoreHubThemeProbe() {
  const { theme, toggleTheme } = useStoreHubTheme();
  return <button type="button" onClick={toggleTheme}>Store Hub theme: {theme}</button>;
}

describe('portal theme isolation', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
  });

  it('keeps Buyer and Store Hub preferences independent and does not theme the document root', async () => {
    render(
      <ThemeProvider>
        <BuyerThemeProbe />
        <StoreHubThemeProvider>
          <StoreHubThemeProbe />
        </StoreHubThemeProvider>
      </ThemeProvider>,
    );

    expect(screen.getByRole('button', { name: 'Buyer theme: light' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Store Hub theme: light' })).toBeInTheDocument();
    expect(document.documentElement).not.toHaveAttribute('data-theme');

    fireEvent.click(screen.getByRole('button', { name: 'Buyer theme: light' }));

    expect(screen.getByRole('button', { name: 'Buyer theme: dark' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Store Hub theme: light' })).toBeInTheDocument();
    await waitFor(() => expect(localStorage.getItem('trustnest-theme')).toBe('dark'));
    expect(localStorage.getItem('trustnest-store-hub-theme')).toBe('light');
    expect(document.documentElement).not.toHaveAttribute('data-theme');
  });

  it('persists Store Hub theme changes under the Store Hub preference key only', async () => {
    render(
      <ThemeProvider>
        <BuyerThemeProbe />
        <StoreHubThemeProvider>
          <StoreHubThemeProbe />
        </StoreHubThemeProvider>
      </ThemeProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Store Hub theme: light' }));

    expect(screen.getByRole('button', { name: 'Store Hub theme: dark' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Buyer theme: light' })).toBeInTheDocument();
    await waitFor(() => expect(localStorage.getItem('trustnest-store-hub-theme')).toBe('dark'));
    expect(localStorage.getItem('trustnest-theme')).toBe('light');
  });
});
