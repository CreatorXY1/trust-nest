import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { DeliveryThemeProvider } from '../../context/DeliveryThemeContext';
import ConfirmationDialog from '../../components/ui/ConfirmationDialog';
import SellerOrdersPage from '../../pages/seller/SellerOrdersPage';
import DeliveryWorkerPortalPage from '../../pages/delivery/DeliveryWorkerPortalPage';
import SellerDeliveryAssignmentPanel from '../../pages/seller/DeliveryWorkspacePage';

const sellerApiMock = vi.hoisted(() => ({
  listOrders: vi.fn(),
  updateOrderStatus: vi.fn(),
  startOrderDelivery: vi.fn(),
}));

const deliveryApiMock = vi.hoisted(() => ({
  listSellerTasks: vi.fn(),
  listEligibleDeliveryWorkers: vi.fn(),
  proposeAssignment: vi.fn(),
  activateAssignment: vi.fn(),
  revokeAssignment: vi.fn(),
  cancelAssignment: vi.fn(),
  reassignTask: vi.fn(),
  listActorTasks: vi.fn(),
  acceptAssignment: vi.fn(),
  declineAssignment: vi.fn(),
  startTask: vi.fn(),
  recordOutcome: vi.fn(),
  completeTask: vi.fn(),
}));

vi.mock('../../services/api', () => ({
  sellerAPI: sellerApiMock,
  deliveryAPI: deliveryApiMock,
}));

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'seller-user-1', name: 'Jordan Cruz', email: 'jordan@example.test' },
  }),
}));

vi.mock('../../context/ThemeContext', () => ({
  useTheme: () => ({ theme: 'dark', toggleTheme: vi.fn() }),
}));

describe('Action-Specific Confirmation Modals', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // =========================================================================
  // ACTION 1: Seller Portal — Start Delivery
  // =========================================================================
  describe('Action 1: Seller Portal — Start Delivery', () => {
    const mockOrder = {
      id: 'ORD-TEST-1001',
      buyer_name: 'Jeffrey Autentico',
      buyer_email: 'jeffrey@example.test',
      status: 'CONFIRMED',
      seller_subtotal: 22770,
      seller_count: 1,
      created_at: '2026-10-30T10:00:00Z',
      items: [
        { id: 'item-1', name: 'Colby 36x75" Bed', quantity: 1, price: 22770 },
      ],
    };

    beforeEach(() => {
      sellerApiMock.listOrders.mockResolvedValue({ orders: [mockOrder] });
      deliveryApiMock.listSellerTasks.mockResolvedValue({ tasks: [] });
      deliveryApiMock.listEligibleDeliveryWorkers.mockResolvedValue({ workers: [] });
      sellerApiMock.startOrderDelivery.mockResolvedValue({ status: 'PROCESSING' });
    });

    it('opens Start Delivery Task? modal only after clicking Start Delivery button', async () => {
      render(
        <MemoryRouter>
          <SellerOrdersPage />
        </MemoryRouter>
      );

      // Verify order is rendered
      expect(await screen.findByText('ORD-TEST-1001')).toBeInTheDocument();

      // Modal should NOT be open initially
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(screen.queryByText('Start Delivery Task?')).not.toBeInTheDocument();

      // Click Start Delivery button
      const startBtn = screen.getByRole('button', { name: 'Start Delivery' });
      fireEvent.click(startBtn);

      // Modal is now open
      const dialog = await screen.findByRole('dialog');
      expect(dialog).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Start Delivery Task?' })).toBeInTheDocument();
      expect(screen.getByText("Are you ready to initiate delivery for this buyer's order?")).toBeInTheDocument();

      // Verify required details
      expect(within(dialog).getByText('ORD-TEST-1001')).toBeInTheDocument();
      expect(screen.getByText('Jeffrey Autentico')).toBeInTheDocument();
      expect(within(dialog).getByText('Colby 36x75" Bed')).toBeInTheDocument();
      expect(screen.getByText(/A delivery task will be created for this order/)).toBeInTheDocument();

      // Verify visual treatment class (Blue / Primary)
      expect(dialog.className).toContain('tn-confirm-dialog-panel--primary');
    });

    it('cancels without calling API when secondary button is clicked', async () => {
      render(
        <MemoryRouter>
          <SellerOrdersPage />
        </MemoryRouter>
      );

      expect(await screen.findByText('ORD-TEST-1001')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Start Delivery' }));

      expect(await screen.findByRole('dialog')).toBeInTheDocument();

      // Click Cancel
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

      // Modal closes
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });

      // API was NOT called
      expect(sellerApiMock.startOrderDelivery).not.toHaveBeenCalled();
    });

    it('executes API and closes modal on primary confirmation', async () => {
      render(
        <MemoryRouter>
          <SellerOrdersPage />
        </MemoryRouter>
      );

      expect(await screen.findByText('ORD-TEST-1001')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Start Delivery' }));

      const dialog = await screen.findByRole('dialog');
      const confirmBtn = screen.getByTestId('confirmation-modal-confirm-btn');

      // Click primary Start Delivery button inside modal
      fireEvent.click(confirmBtn);

      await waitFor(() => {
        expect(sellerApiMock.startOrderDelivery).toHaveBeenCalledWith('ORD-TEST-1001');
      });

      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });

      expect(await screen.findByText(/Delivery started for order ORD-TEST-1001/)).toBeInTheDocument();
    });

    it('keeps modal open and displays error when API fails', async () => {
      sellerApiMock.startOrderDelivery.mockRejectedValueOnce(new Error('Server capacity exceeded'));

      render(
        <MemoryRouter>
          <SellerOrdersPage />
        </MemoryRouter>
      );

      expect(await screen.findByText('ORD-TEST-1001')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Start Delivery' }));

      const confirmBtn = screen.getByTestId('confirmation-modal-confirm-btn');
      fireEvent.click(confirmBtn);

      // Error message is displayed inside the modal
      expect((await screen.findAllByText('Server capacity exceeded')).length).toBeGreaterThan(0);
      // Dialog remains open
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });
  });

  // =========================================================================
  // ACTIONS 2, 3, 4: Seller Portal — Activate, Revoke, Cancel Assignment
  // =========================================================================
  describe('Actions 2, 3, 4: Seller Portal — Delivery Assignments', () => {
    const mockWorker = { userId: 'worker-101', displayName: 'Jonny L. Autentico' };

    const proposedTask = {
      taskId: 'task-prop-01',
      orderId: 'ORD-PROP-01',
      taskState: 'NOT_STARTED',
      taskVersion: 1,
      assignments: [
        {
          assignmentId: 'asgn-prop-01',
          actorUserId: 'worker-101',
          actorSubjectType: 'INTERNAL_USER',
          status: 'PROPOSED',
          version: 1,
          isPrimary: true,
        },
      ],
    };

    const assignedTask = {
      taskId: 'task-asgn-02',
      orderId: 'ORD-ASGN-02',
      taskState: 'NOT_STARTED',
      taskVersion: 2,
      assignments: [
        {
          assignmentId: 'asgn-asgn-02',
          actorUserId: 'worker-101',
          actorSubjectType: 'INTERNAL_USER',
          status: 'ASSIGNED',
          version: 2,
          isPrimary: true,
        },
      ],
    };

    it('Action 2: Activate Assignment modal opens, displays details, and triggers API', async () => {
      deliveryApiMock.listSellerTasks.mockResolvedValue({ tasks: [proposedTask] });
      deliveryApiMock.listEligibleDeliveryWorkers.mockResolvedValue({ workers: [mockWorker] });
      deliveryApiMock.activateAssignment.mockResolvedValue({});

      render(<SellerDeliveryAssignmentPanel />);

      expect(await screen.findByText('Order ORD-PROP-01')).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

      // Click Activate assignment button
      fireEvent.click(screen.getByRole('button', { name: 'Activate assignment' }));

      // Modal is visible
      const dialog = await screen.findByRole('dialog');
      expect(dialog).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Activate Delivery Assignment?' })).toBeInTheDocument();
      expect(screen.getByText('You are about to activate the proposed delivery worker assignment.')).toBeInTheDocument();
      expect(screen.getByText('task-prop-01')).toBeInTheDocument();
      expect(screen.getByText('Jonny L. Autentico')).toBeInTheDocument();
      expect(dialog.className).toContain('tn-confirm-dialog-panel--primary');

      // Test cancel button
      fireEvent.click(screen.getByRole('button', { name: 'Go Back' }));
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });
      expect(deliveryApiMock.activateAssignment).not.toHaveBeenCalled();

      // Open and confirm
      fireEvent.click(screen.getByRole('button', { name: 'Activate assignment' }));
      const confirmBtn = screen.getByTestId('confirmation-modal-confirm-btn');
      fireEvent.click(confirmBtn);

      await waitFor(() => {
        expect(deliveryApiMock.activateAssignment).toHaveBeenCalledWith(
          'asgn-prop-01',
          expect.objectContaining({
            expectedTaskVersion: 1,
            expectedAssignmentVersion: 1,
          })
        );
      });
    });

    it('Action 3: Revoke Assignment modal uses amber/warning, validates reason, and calls revoke API', async () => {
      deliveryApiMock.listSellerTasks.mockResolvedValue({ tasks: [assignedTask] });
      deliveryApiMock.listEligibleDeliveryWorkers.mockResolvedValue({ workers: [mockWorker] });
      deliveryApiMock.revokeAssignment.mockResolvedValue({});

      render(<SellerDeliveryAssignmentPanel />);

      expect(await screen.findByText('Order ORD-ASGN-02')).toBeInTheDocument();

      // Click Revoke assignment
      fireEvent.click(screen.getByRole('button', { name: 'Revoke assignment' }));

      const dialog = await screen.findByRole('dialog');
      expect(dialog).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Revoke Delivery Assignment?' })).toBeInTheDocument();
      expect(screen.getByText("Are you sure you want to revoke this delivery worker's assignment?")).toBeInTheDocument();
      expect(dialog.className).toContain('tn-confirm-dialog-panel--warning');

      // Try confirming without reason
      const confirmBtn = screen.getByTestId('confirmation-modal-confirm-btn');
      fireEvent.click(confirmBtn);
      expect(await screen.findByText('A valid reason is required to proceed.')).toBeInTheDocument();
      expect(deliveryApiMock.revokeAssignment).not.toHaveBeenCalled();

      // Provide reason and confirm
      const reasonInput = screen.getByLabelText(/Reason for revocation/);
      fireEvent.change(reasonInput, { target: { value: 'Worker requested cancellation due to schedule' } });
      fireEvent.click(confirmBtn);

      await waitFor(() => {
        expect(deliveryApiMock.revokeAssignment).toHaveBeenCalledWith(
          'asgn-asgn-02',
          expect.objectContaining({
            reason: 'Worker requested cancellation due to schedule',
          })
        );
      });
    });

    it('Action 4: Cancel Assignment modal uses red/destructive, validates reason, and calls cancel API', async () => {
      deliveryApiMock.listSellerTasks.mockResolvedValue({ tasks: [assignedTask] });
      deliveryApiMock.listEligibleDeliveryWorkers.mockResolvedValue({ workers: [mockWorker] });
      deliveryApiMock.cancelAssignment.mockResolvedValue({});

      render(<SellerDeliveryAssignmentPanel />);

      expect(await screen.findByText('Order ORD-ASGN-02')).toBeInTheDocument();

      // Click Cancel assignment
      fireEvent.click(screen.getByRole('button', { name: 'Cancel assignment' }));

      const dialog = await screen.findByRole('dialog');
      expect(dialog).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Cancel Delivery Assignment?' })).toBeInTheDocument();
      expect(screen.getByText('Are you sure you want to cancel this delivery assignment?')).toBeInTheDocument();
      expect(dialog.className).toContain('tn-confirm-dialog-panel--destructive');

      // Try confirming without reason
      const confirmBtn = screen.getByTestId('confirmation-modal-confirm-btn');
      fireEvent.click(confirmBtn);
      expect(await screen.findByText('A valid reason is required to proceed.')).toBeInTheDocument();
      expect(deliveryApiMock.cancelAssignment).not.toHaveBeenCalled();

      // Provide reason and confirm
      const reasonInput = screen.getByLabelText(/Reason for cancellation/);
      fireEvent.change(reasonInput, { target: { value: 'Customer rescheduled delivery for next week' } });
      fireEvent.click(confirmBtn);

      await waitFor(() => {
        expect(deliveryApiMock.cancelAssignment).toHaveBeenCalledWith(
          'asgn-asgn-02',
          expect.objectContaining({
            reason: 'Customer rescheduled delivery for next week',
          })
        );
      });

      // Verify revocation and cancellation remain strictly separate operations
      expect(deliveryApiMock.revokeAssignment).not.toHaveBeenCalled();
    });
  });

  // =========================================================================
  // ACTIONS 5 & 6: Delivery Portal — Start Delivery & Confirm Delivered
  // =========================================================================
  describe('Actions 5 & 6: Delivery Portal Actions', () => {
    const taskNotStarted = {
      assignmentId: 'asgn-start-01',
      taskId: 'task-start-01',
      orderId: 'ORD-START-01',
      assignmentState: 'ACCEPTED',
      taskState: 'NOT_STARTED',
      taskVersion: 1,
      assignmentVersion: 1,
      canExecute: true,
      recipientName: 'Maria Santos',
      businessName: 'Mandaue Foam',
      address: { line1: '76-A Bucana', city: 'Davao City', province: 'Davao del Sur' },
      items: [{ name: 'Colby 36x75" Bed', quantity: 1 }],
      assignedAt: '2026-10-30T10:00:00Z',
    };

    const taskInProgress = {
      assignmentId: 'asgn-prog-02',
      taskId: 'task-prog-02',
      orderId: 'ORD-PROG-02',
      assignmentState: 'ACCEPTED',
      taskState: 'IN_PROGRESS',
      orderState: 'OUT_FOR_DELIVERY',
      orderVersion: 3,
      taskVersion: 2,
      assignmentVersion: 2,
      canExecute: true,
      deliveryCompletionEnabled: true,
      recipientName: 'Maria Santos',
      businessName: 'Mandaue Foam',
      address: { line1: '76-A Bucana', city: 'Davao City', province: 'Davao del Sur' },
      items: [{ name: 'Colby 36x75" Bed', quantity: 1 }],
      startedAt: '2026-10-30T10:05:00Z',
    };

    function renderDeliveryPortal(task) {
      deliveryApiMock.listActorTasks.mockResolvedValue({ tasks: [task] });
      return render(
        <DeliveryThemeProvider>
          <MemoryRouter initialEntries={['/delivery?view=tasks']}>
            <Routes>
              <Route path="/delivery" element={<DeliveryWorkerPortalPage />} />
            </Routes>
          </MemoryRouter>
        </DeliveryThemeProvider>
      );
    }

    it('Action 5: Delivery Portal — Start Delivery modal opens and records attempt on confirm', async () => {
      deliveryApiMock.startTask.mockResolvedValue({});
      renderDeliveryPortal(taskNotStarted);

      expect(await screen.findByRole('heading', { name: 'Order ORD-START-01' })).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

      // Click Start delivery button
      fireEvent.click(screen.getByRole('button', { name: 'Start delivery' }));

      // Modal opens
      const dialog = await screen.findByRole('dialog');
      expect(dialog).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Ready to Start Delivery?' })).toBeInTheDocument();
      expect(screen.getByText('Please confirm that you are ready to begin this delivery attempt.')).toBeInTheDocument();
      expect(screen.getByText(/76-A Bucana, Davao City, Davao del Sur/)).toBeInTheDocument();
      expect(within(dialog).getByText('Mandaue Foam')).toBeInTheDocument();
      expect(dialog.className).toContain('tn-confirm-dialog-panel--primary');

      // Test secondary button "Not Yet"
      fireEvent.click(screen.getByRole('button', { name: 'Not Yet' }));
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });
      expect(deliveryApiMock.startTask).not.toHaveBeenCalled();

      // Open again and confirm
      fireEvent.click(screen.getByRole('button', { name: 'Start delivery' }));
      fireEvent.click(screen.getByTestId('confirmation-modal-confirm-btn'));

      await waitFor(() => {
        expect(deliveryApiMock.startTask).toHaveBeenCalledWith(
          'task-start-01',
          expect.objectContaining({
            expectedTaskVersion: 1,
            expectedAssignmentVersion: 1,
          })
        );
      });
    });

    it('Action 6: Delivery Portal — Confirm Delivered validates evidence first, preserves form on cancel, and submits on confirm', async () => {
      deliveryApiMock.completeTask.mockResolvedValue({});
      renderDeliveryPortal(taskInProgress);

      expect(await screen.findByRole('heading', { name: 'Order ORD-PROG-02' })).toBeInTheDocument();

      // Attempt to confirm without note or evidence
      const confirmDeliveredBtn = screen.getByRole('button', { name: 'Confirm delivered' });
      fireEvent.click(confirmDeliveredBtn);

      // Validation error shown on form, modal NOT opened
      expect(
        (await screen.findAllByText('Add a delivery note or photo/signature evidence before confirming delivery.')).length
      ).toBeGreaterThan(0);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

      // Add confirmation note
      const noteInput = screen.getByLabelText(/Delivery confirmation note/);
      fireEvent.change(noteInput, { target: { value: 'Handed directly to buyer at gate' } });

      // Click Confirm delivered again
      fireEvent.click(confirmDeliveredBtn);

      // Confirmation modal now opens
      const dialog = await screen.findByRole('dialog');
      expect(dialog).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Confirm Successful Delivery?' })).toBeInTheDocument();
      expect(screen.getByText(/Please verify that the order has been successfully delivered/)).toBeInTheDocument();
      expect(dialog.className).toContain('tn-confirm-dialog-panel--success');

      // Verify checklist
      expect(screen.getByText('Verify that the order was handed over successfully.')).toBeInTheDocument();
      expect(screen.getByText('Review the delivery confirmation note.')).toBeInTheDocument();
      expect(screen.getByText('Ensure the required supporting evidence is attached.')).toBeInTheDocument();

      // Secondary action "Review Again" closes modal and preserves note
      fireEvent.click(screen.getByRole('button', { name: 'Review Again' }));
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });
      expect(noteInput.value).toBe('Handed directly to buyer at gate');
      expect(deliveryApiMock.completeTask).not.toHaveBeenCalled();

      // Click Confirm delivered again and confirm modal
      fireEvent.click(confirmDeliveredBtn);
      fireEvent.click(screen.getByTestId('confirmation-modal-confirm-btn'));

      await waitFor(() => {
        expect(deliveryApiMock.completeTask).toHaveBeenCalledWith(
          'task-prog-02',
          expect.any(FormData)
        );
      });
    });
  });

  // =========================================================================
  // MODAL INTERACTION & ACCESSIBILITY
  // =========================================================================
  describe('Modal Interaction & Accessibility', () => {
    it('supports closing via Escape key, close icon, and backdrop click when safe', async () => {
      const onClose = vi.fn();
      const onConfirm = vi.fn();

      const { rerender } = render(
        <ConfirmationDialog
          isOpen={true}
          onClose={onClose}
          onConfirm={onConfirm}
          title="Test Modal"
          description="Test description"
        />
      );

      // Escape key
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(onClose).toHaveBeenCalledTimes(1);

      // Close button
      fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
      expect(onClose).toHaveBeenCalledTimes(2);

      // Backdrop click
      fireEvent.click(screen.getByTestId('confirmation-modal-backdrop'));
      expect(onClose).toHaveBeenCalledTimes(3);

      // When loading/busy, Escape and backdrop must NOT dismiss
      onClose.mockClear();
      rerender(
        <ConfirmationDialog
          isOpen={true}
          onClose={onClose}
          onConfirm={onConfirm}
          title="Test Modal"
          loading={true}
        />
      );

      fireEvent.keyDown(window, { key: 'Escape' });
      expect(onClose).not.toHaveBeenCalled();

      fireEvent.click(screen.getByTestId('confirmation-modal-backdrop'));
      expect(onClose).not.toHaveBeenCalled();
    });
  });
});
