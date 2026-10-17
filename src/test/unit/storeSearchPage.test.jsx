import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import StoreSearchPage from '../../pages/stores/StoreSearchPage';

const { directoryMock } = vi.hoisted(() => ({ directoryMock: vi.fn() }));

vi.mock('../../services/api', () => ({
  storesAPI: { directory: directoryMock },
}));

describe('StoreSearchPage', () => {
  beforeEach(() => {
    directoryMock.mockReset();
    directoryMock.mockResolvedValue({ shops: [] });
  });

  it('renders the page heading and shows empty-state copy when no shops are verified yet', async () => {
    render(
      <MemoryRouter>
        <StoreSearchPage />
      </MemoryRouter>
    );

    expect(screen.getByText('Find verified shops in Davao')).toBeInTheDocument();
    // Wait for the directory request to resolve before asserting its empty state.
    expect(await screen.findByText('0 matches')).toBeInTheDocument();
    expect(
      screen.getByText(/no verified registered shops match that search/i)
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

    expect(await screen.findByText('0 matches')).toBeInTheDocument();
    expect(
      screen.getByText(/no verified registered shops match that search/i)
    ).toBeInTheDocument();
  });
});
