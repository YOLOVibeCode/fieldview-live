/**
 * An Owner sets the team page's season pass in the owner portal; a Manager only sees it.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { apiClient } from '@/lib/api-client';

import { SeasonPassPanel } from '../SeasonPassPanel';

vi.mock('@/lib/api-client', () => ({
  apiClient: {
    ownerSeasonPass: vi.fn(),
    saveOwnerSeasonPass: vi.fn(),
  },
}));

const load = vi.mocked(apiClient.ownerSeasonPass);
const save = vi.mocked(apiClient.saveOwnerSeasonPass);

const OFF = { enabled: false, priceInCents: null, startsAt: null, endsAt: null, label: null };

async function show(canEdit = true) {
  render(<SeasonPassPanel teamPageId="page-1" teamSlug="tchs" ownerToken="tok" canEdit={canEdit} />);
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  load.mockResolvedValue(OFF);
  save.mockImplementation((_t, _id, s) => Promise.resolve({ ...s, extendedPasses: 0 }));
});

describe('SeasonPassPanel', () => {
  it('lets an Owner turn on a season pass with a price and the season dates', async () => {
    await show();

    fireEvent.click(screen.getByTestId('checkbox-season-pass-tchs'));
    fireEvent.change(screen.getByTestId('input-season-price-tchs'), { target: { value: '50' } });
    fireEvent.change(screen.getByTestId('input-season-start-tchs'), { target: { value: '2026-12-01' } });
    fireEvent.change(screen.getByTestId('input-season-end-tchs'), { target: { value: '2027-02-28' } });
    fireEvent.change(screen.getByTestId('input-season-label-tchs'), { target: { value: '2026–27 Soccer' } });
    fireEvent.click(screen.getByTestId('btn-save-season-pass-tchs'));

    await waitFor(() => expect(save).toHaveBeenCalled());
    const [token, id, settings] = save.mock.calls[0]!;
    expect(token).toBe('tok');
    expect(id).toBe('page-1');
    expect(settings).toMatchObject({ enabled: true, priceInCents: 5000, label: '2026–27 Soccer' });
    // The season starts at the start of its first day and ends at the end of its last, local time.
    expect(new Date(settings.startsAt!).getDate()).toBe(1);
    expect(new Date(settings.endsAt!).getDate()).toBe(28);
    expect(new Date(settings.endsAt!).getHours()).toBe(23);
    await waitFor(() => expect(screen.getByTestId('status-season-pass-tchs')).toHaveTextContent('Saved'));
  });

  it('shows the saved settings', async () => {
    load.mockResolvedValue({
      enabled: true,
      priceInCents: 4000,
      startsAt: null,
      endsAt: new Date(2027, 1, 28, 23, 59, 59).toISOString(),
      label: 'Spring',
    });
    await show();

    expect(screen.getByTestId('checkbox-season-pass-tchs')).toBeChecked();
    expect(screen.getByTestId('input-season-price-tchs')).toHaveValue('40');
    expect(screen.getByTestId('input-season-end-tchs')).toHaveValue('2027-02-28');
    expect(screen.getByTestId('input-season-label-tchs')).toHaveValue('Spring');
  });

  it("shows the server's reason when a save is refused", async () => {
    save.mockRejectedValue(new Error('Connect payments at /owners/payments before enabling a paywall.'));
    await show();

    fireEvent.click(screen.getByTestId('checkbox-season-pass-tchs'));
    fireEvent.change(screen.getByTestId('input-season-price-tchs'), { target: { value: '50' } });
    fireEvent.change(screen.getByTestId('input-season-end-tchs'), { target: { value: '2027-02-28' } });
    fireEvent.click(screen.getByTestId('btn-save-season-pass-tchs'));

    await waitFor(() => expect(screen.getByTestId('error-season-pass-tchs')).toHaveTextContent('Connect payments'));
  });

  it('shows a Manager the pass but not the controls to change it', async () => {
    load.mockResolvedValue({ ...OFF, enabled: true, priceInCents: 4000, endsAt: new Date(2027, 1, 28).toISOString() });
    await show(false);

    expect(screen.getByTestId('summary-season-pass-tchs')).toHaveTextContent('$40.00');
    expect(screen.queryByTestId('btn-save-season-pass-tchs')).not.toBeInTheDocument();
    expect(screen.getByTestId('note-season-pass-owner-only-tchs')).toBeInTheDocument();
  });
});
