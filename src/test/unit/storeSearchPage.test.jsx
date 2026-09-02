import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import StoreSearchPage from '../../pages/stores/StoreSearchPage';

describe('StoreSearchPage', () => {
  it('renders the page heading and shows empty-state copy when no shops are verified yet', async () => {
    render(
      <MemoryRouter>
        <StoreSearchPage />
      </MemoryRouter>
    );

    expect(screen.getByText('Find verified shops in Davao')).toBeInTheDocument();
    // No shops are verified yet — the directory intentionally shows 0 matches
    expect(screen.getByText('0 matches')).toBeInTheDocument();
    expect(
      screen.getByText(/no registered shop matches that search yet/i)
    ).toBeInTheDocument();
  });

  it('shows 0 matches and empty-state copy when typing a query with no shops seeded', async () => {
    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <StoreSearchPage />
      </MemoryRouter>
    );

    const searchInput = screen.getByPlaceholderText(/search by shop, district, or specialty/i);
    await user.type(searchInput, 'Bayan');

    expect(screen.getByText('0 matches')).toBeInTheDocument();
    expect(
      screen.getByText(/no registered shop matches that search yet/i)
    ).toBeInTheDocument();
  });
});
