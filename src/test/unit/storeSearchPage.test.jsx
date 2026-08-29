import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import StoreSearchPage from '../../pages/stores/StoreSearchPage';

describe('StoreSearchPage', () => {
  it('shows Davao verified shops and filters by matching shop name', async () => {
    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <StoreSearchPage />
      </MemoryRouter>
    );

    expect(screen.getByText('Find verified shops in Davao')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Davao City Market' })).toBeInTheDocument();

    const searchInput = screen.getByPlaceholderText(/search by shop, district, or specialty/i);
    await user.clear(searchInput);
    await user.type(searchInput, 'Bayan');

    expect(screen.getByRole('heading', { name: 'Bayanihan Home Center' })).toBeInTheDocument();
    expect(screen.queryByText('Davao City Market')).not.toBeInTheDocument();
  });
});
