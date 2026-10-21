import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { DeliveryThemeProvider } from '../../context/DeliveryThemeContext';

const api = vi.hoisted(() => ({
  listActorTasks: vi.fn(),
  acceptAssignment: vi.fn(),
  declineAssignment: vi.fn(),
  startTask: vi.fn(),
  recordOutcome: vi.fn(),
  completeTask: vi.fn(),
}));

vi.mock('../../services/api', () => ({ deliveryAPI: api }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user: { name: 'Jordan Cruz', email: 'jordan@example.test' } }) }));
vi.mock('../../context/ThemeContext', () => ({ useTheme: () => ({ theme: 'light', toggleTheme: vi.fn() }) }));

import DeliveryWorkerPortalPage from '../../pages/delivery/DeliveryWorkerPortalPage';

const tasks = [
  {
    assignmentId: 'assignment-pending', taskId: 'task-pending', orderId: 'TN-1001',
    assignmentState: 'ASSIGNED', taskState: 'NOT_STARTED', taskVersion: 2,
    assignmentVersion: 3, canExecute: true, recipientName: 'Maria Santos',
    address: { line1: '12 Example Street', city: 'Davao City', province: 'Davao del Sur' },
    items: [{ name: 'Package', quantity: 1 }], assignedAt: '2026-10-20T01:00:00Z',
  },
  {
    assignmentId: 'assignment-active', taskId: 'task-active', orderId: 'TN-1002',
    assignmentState: 'ACCEPTED', taskState: 'IN_PROGRESS', taskVersion: 4,
    assignmentVersion: 2, canExecute: false, recipientName: 'Hidden Recipient',
    address: { city: 'Hidden City', province: 'Hidden Province' },
  },
  {
    assignmentId: 'assignment-complete', taskId: 'task-complete', orderId: 'TN-1003',
    assignmentState: 'ACCEPTED', taskState: 'COMPLETED', taskVersion: 5,
    assignmentVersion: 2, canExecute: false,
  },
];

function renderPortal(path = '/delivery') {
  return render(<DeliveryThemeProvider>
    <MemoryRouter initialEntries={[path]}>
      <Routes><Route path="/delivery" element={<DeliveryWorkerPortalPage />} /></Routes>
    </MemoryRouter>
  </DeliveryThemeProvider>);
}

describe('DeliveryWorkerPortalPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.listActorTasks.mockResolvedValue({ tasks });
    api.acceptAssignment.mockResolvedValue({});
    api.declineAssignment.mockResolvedValue({});
    api.startTask.mockResolvedValue({});
    api.recordOutcome.mockResolvedValue({});
    api.completeTask.mockResolvedValue({});
  });

  it('derives dashboard counts from the assigned-task response', async () => {
    renderPortal();

    expect(await screen.findByRole('heading', { name: 'Good morning, Jordan' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Assigned deliveries3' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Completed1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'In progress1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Needs response1' })).toBeInTheDocument();
    expect(screen.getAllByText('Order TN-1001').length).toBeGreaterThan(0);
  });

  it('filters tasks without exposing details on non-executable assignments', async () => {
    renderPortal('/delivery?view=tasks');
    await screen.findByRole('heading', { name: 'My Tasks' });
    fireEvent.click(screen.getByRole('button', { name: /Order TN-1002/ }));
    expect(screen.getAllByText('Details hidden').length).toBeGreaterThan(0);
    expect(screen.queryByText('Hidden Recipient')).not.toBeInTheDocument();
    expect(screen.queryByText('Hidden City')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Needs response/ }));

    expect(screen.getAllByText('Order TN-1001').length).toBeGreaterThan(0);
    expect(screen.queryByText('Order TN-1002')).not.toBeInTheDocument();
    expect(screen.getAllByText('Maria Santos').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Davao City').length).toBeGreaterThan(0);
  });

  it('keeps assignment actions on the existing API with version and idempotency fields', async () => {
    renderPortal('/delivery?view=tasks');
    fireEvent.click(await screen.findByRole('button', { name: 'Accept assignment' }));

    await waitFor(() => expect(api.acceptAssignment).toHaveBeenCalledTimes(1));
    expect(api.acceptAssignment).toHaveBeenCalledWith('task-pending', expect.objectContaining({
      expectedTaskVersion: 2,
      expectedAssignmentVersion: 3,
      idempotencyKey: expect.any(String),
    }));
  });
});
