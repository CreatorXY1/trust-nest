import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AdminApi } from '../preload/index';
import { ApiError, DeliveryCompletionPrerequisiteIdSchema } from '../shared/ipc-contracts';
import { DeliveryCompletionGateView } from '../renderer/src/views/DeliveryCompletionGateView';

afterEach(() => vi.restoreAllMocks());

const PREREQUISITES = DeliveryCompletionPrerequisiteIdSchema.options;

function renderGate(openDeliveryCompletionGate = vi.fn().mockResolvedValue({
  gate_id: 'DELIVERY_COMPLETION', state: 'OPEN', version: 13, changed_at: '2026-10-17T00:00:00.000Z',
})) {
  const api = { openDeliveryCompletionGate } as unknown as AdminApi;
  const view = render(<DeliveryCompletionGateView api={api} onAuthError={vi.fn()} onForbidden={vi.fn()} />);
  return { ...view, openDeliveryCompletionGate };
}

function fillAndAttest(container: HTMLElement) {
  fireEvent.change(screen.getByLabelText('Authoritative version from fresh snapshot'), { target: { value: '12' } });
  fireEvent.click(screen.getByRole('checkbox', { name: /I just obtained a fresh read-only snapshot/ }));
  fireEvent.change(screen.getByLabelText('Change reason'), { target: { value: 'Governed change for reviewed delivery completion capability.' } });
  fireEvent.change(screen.getByLabelText('Change record reference'), { target: { value: 'change-record://delivery-completion/2026-10-17' } });
  PREREQUISITES.forEach((id) => {
    fireEvent.change(screen.getByLabelText(id), { target: { value: `evidence://${id}` } });
  });
  container.querySelectorAll<HTMLInputElement>('.delivery-gate-attestation input[type="checkbox"]').forEach((checkbox) => fireEvent.click(checkbox));
  fireEvent.change(screen.getByLabelText('Confirmation phrase'), { target: { value: 'OPEN DELIVERY_COMPLETION' } });
}

describe('Delivery Completion Gate governed UI', () => {
  it('does not fetch or submit on load or when all evidence attestations are selected', () => {
    const { container, openDeliveryCompletionGate } = renderGate();
    expect(openDeliveryCompletionGate).not.toHaveBeenCalled();
    container.querySelectorAll<HTMLInputElement>('.delivery-gate-attestation input[type="checkbox"]').forEach((checkbox) => fireEvent.click(checkbox));
    expect(openDeliveryCompletionGate).not.toHaveBeenCalled();
    expect((screen.getByRole('button', { name: 'Open DELIVERY_COMPLETION' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/cannot read the current gate state or create a snapshot/)).toBeDefined();
  });

  it('provides bulk attestation without fabricating evidence references or enabling submission', () => {
    renderGate();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select all attestations' }));
    expect((screen.getByRole('checkbox', { name: 'Select all attestations' }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText(`0 of ${PREREQUISITES.length} complete`)).toBeDefined();
    expect((screen.getByRole('button', { name: 'Open DELIVERY_COMPLETION' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('Verification unavailable in client')).toBeDefined();
  });

  it('submits operator-entered attestations once after explicit confirmation', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { container, openDeliveryCompletionGate } = renderGate();
    fillAndAttest(container);
    fireEvent.click(screen.getByRole('button', { name: 'Open DELIVERY_COMPLETION' }));

    await waitFor(() => expect(openDeliveryCompletionGate).toHaveBeenCalledTimes(1));
    expect(openDeliveryCompletionGate).toHaveBeenCalledWith({
      expectedVersion: 12,
      reason: 'Governed change for reviewed delivery completion capability.',
      evidenceReference: 'change-record://delivery-completion/2026-10-17',
      prerequisiteEvidence: PREREQUISITES.map((id) => ({ id, status: 'VERIFIED', evidenceReference: `evidence://${id}` })),
    });
    expect((await screen.findByRole('status')).textContent).toContain('is OPEN at version 13');
  });

  it('reports stale-version conflicts without retrying the consequential request', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const open = vi.fn().mockRejectedValue(new ApiError('The gate changed.', 409, 'RUNTIME_GATE_VERSION_CONFLICT'));
    const { container } = renderGate(open);
    fillAndAttest(container);
    fireEvent.click(screen.getByRole('button', { name: 'Open DELIVERY_COMPLETION' }));

    expect((await screen.findByRole('alert')).textContent).toContain('No retry was made');
    expect(open).toHaveBeenCalledTimes(1);
  });
});
