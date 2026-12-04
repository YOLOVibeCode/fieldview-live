import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { PlatformFeeSettings, type PlatformFeeApi } from '../PlatformFeeSettings';

function fakeApi(over: Partial<PlatformFeeApi> = {}): PlatformFeeApi {
  return {
    getConfig: vi.fn().mockResolvedValue({ platformFeeBps: 1000, maxPlatformFeeBps: 3000, updatedAt: null }),
    updateFee: vi.fn().mockImplementation((bps: number) =>
      Promise.resolve({ platformFeeBps: bps, maxPlatformFeeBps: 3000, updatedAt: '2026-12-04T12:00:00Z' }),
    ),
    findOwnerFee: vi.fn().mockResolvedValue({
      ownerAccountId: 'coach-1',
      name: 'Acel Test School',
      contactEmail: 'coach@x.com',
      overrideBps: null,
      effectiveBps: 1000,
    }),
    setOwnerFee: vi.fn().mockImplementation((id: string, bps: number | null) =>
      Promise.resolve({ ownerAccountId: id, overrideBps: bps, effectiveBps: bps ?? 1000 }),
    ),
    ...over,
  };
}

describe('PlatformFeeSettings', () => {
  it('shows the current fee as a percent', async () => {
    render(<PlatformFeeSettings api={fakeApi()} />);
    expect(await screen.findByTestId('platform-fee-input')).toHaveValue(10);
  });

  it('saves 5% as 500 basis points and shows what a coach keeps on a $1 sale', async () => {
    const api = fakeApi();
    render(<PlatformFeeSettings api={api} />);
    const input = await screen.findByTestId('platform-fee-input');
    fireEvent.change(input, { target: { value: '5' } });

    expect(screen.getByTestId('fee-example-100')).toHaveTextContent('$0.05');
    expect(screen.getByTestId('fee-example-100')).toHaveTextContent('$0.62');

    fireEvent.click(screen.getByTestId('btn-save-platform-fee'));
    await waitFor(() => expect(api.updateFee).toHaveBeenCalledWith(500));
    expect(await screen.findByTestId('platform-fee-saved')).toHaveTextContent('5%');
  });

  it('refuses a fee above the ceiling without calling the API', async () => {
    const api = fakeApi();
    render(<PlatformFeeSettings api={api} />);
    const input = await screen.findByTestId('platform-fee-input');
    fireEvent.change(input, { target: { value: '31' } });
    fireEvent.click(screen.getByTestId('btn-save-platform-fee'));
    expect(await screen.findByTestId('platform-fee-error')).toHaveTextContent('0% and 30%');
    expect(api.updateFee).not.toHaveBeenCalled();
  });

  it('finds a coach by email and gives them their own rate, then clears it', async () => {
    const api = fakeApi();
    render(<PlatformFeeSettings api={api} />);
    fireEvent.change(await screen.findByTestId('owner-fee-email'), { target: { value: 'coach@x.com' } });
    fireEvent.click(screen.getByTestId('btn-find-owner-fee'));
    expect(await screen.findByTestId('owner-fee-result')).toHaveTextContent('Acel Test School');
    expect(screen.getByTestId('owner-fee-result')).toHaveTextContent('platform fee');

    fireEvent.change(screen.getByTestId('owner-fee-input'), { target: { value: '0' } });
    fireEvent.click(screen.getByTestId('btn-save-owner-fee'));
    await waitFor(() => expect(api.setOwnerFee).toHaveBeenCalledWith('coach-1', 0));
    expect(await screen.findByTestId('owner-fee-result')).toHaveTextContent('0%');

    fireEvent.click(screen.getByTestId('btn-clear-owner-fee'));
    await waitFor(() => expect(api.setOwnerFee).toHaveBeenLastCalledWith('coach-1', null));
  });

  it('shows the API error when saving fails (for example, a support admin)', async () => {
    const api = fakeApi({ updateFee: vi.fn().mockRejectedValue(new Error('SuperAdmin access required')) });
    render(<PlatformFeeSettings api={api} />);
    fireEvent.change(await screen.findByTestId('platform-fee-input'), { target: { value: '5' } });
    fireEvent.click(screen.getByTestId('btn-save-platform-fee'));
    expect(await screen.findByTestId('platform-fee-error')).toHaveTextContent('SuperAdmin access required');
  });
});
