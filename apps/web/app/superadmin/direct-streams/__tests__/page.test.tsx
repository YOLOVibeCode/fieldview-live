/**
 * Super admin: a new team page must be given to an owner account the admin chooses, and an
 * existing one can be moved to another account that has an Owner.
 */

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { apiRequest } from '../../../../lib/api-client';
import SuperAdminDirectStreamsPage from '../page';

vi.mock('../../../../lib/api-client', () => {
  class ApiError extends Error {
    constructor(
      public status: number,
      public code: string,
      message: string
    ) {
      super(message);
    }
  }
  return { apiRequest: vi.fn(), ApiError };
});

vi.mock('../EventManagement', () => ({
  EventManagement: () => <div data-testid="stub-event-management" />,
}));

const api = vi.mocked(apiRequest);

const ACCOUNT_A = { id: 'acct-a', name: 'TCHS Boosters', contactEmail: 'a@example.com', ownerCount: 1, members: [{ email: 'coach@example.com', level: 'owner' as const }] };
const ACCOUNT_B = {
  id: 'acct-b',
  name: 'Sting Soccer',
  contactEmail: 'b@example.com',
  ownerCount: 2,
  members: [
    { email: 'one@example.com', level: 'owner' as const },
    { email: 'two@example.com', level: 'manager' as const },
  ],
};
const ACCOUNT_EMPTY = { id: 'acct-c', name: 'Nobody Yet', contactEmail: 'c@example.com', ownerCount: 0, members: [{ email: 'm@example.com', level: 'manager' as const }] };

const STREAM = {
  id: 'page-1',
  slug: 'tchs',
  title: 'TCHS',
  status: 'active',
  scheduledStartAt: null,
  paywallEnabled: false,
  priceInCents: 0,
  chatEnabled: true,
  scoreboardEnabled: false,
  listed: true,
  registrationsCount: 0,
  ownerAccount: { id: 'acct-a', name: 'TCHS Boosters', contactEmail: 'a@example.com' },
  createdAt: '2026-11-01T00:00:00.000Z',
};

function answers(): void {
  api.mockImplementation((path: string, options?: { method?: string }) => {
    if (path.startsWith('/api/admin/direct-streams/owner-accounts')) {
      return Promise.resolve({ accounts: [ACCOUNT_A, ACCOUNT_B, ACCOUNT_EMPTY] });
    }
    if (path.startsWith('/api/admin/direct-streams') && (options?.method ?? 'GET') === 'GET') {
      return Promise.resolve({ streams: [STREAM] });
    }
    return Promise.resolve({});
  });
}

async function renderPage() {
  render(<SuperAdminDirectStreamsPage />);
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

/** The bodies sent in requests of this kind. */
function sent(method: string, path: string): Record<string, unknown>[] {
  return api.mock.calls
    .filter(([p, o]) => p === path && (o as { method?: string } | undefined)?.method === method)
    .map(([, o]) => JSON.parse((o as { body: string }).body) as Record<string, unknown>);
}

beforeEach(() => {
  vi.resetAllMocks();
  answers();
});

describe('creating a team page', () => {
  async function openDrawer() {
    await renderPage();
    fireEvent.click(screen.getByTestId('btn-create-stream'));
  }

  function fillTheRest() {
    fireEvent.change(screen.getByTestId('input-slug'), { target: { value: 'new-team' } });
    fireEvent.change(screen.getByTestId('input-title'), { target: { value: 'New Team' } });
    fireEvent.change(screen.getByTestId('input-admin-password'), { target: { value: 'long-enough-password' } });
  }

  it('lists the accounts, and will not offer one that has no owner', async () => {
    await openDrawer();

    const options = Array.from(screen.getByTestId('dropdown-owner-account').querySelectorAll('option'));
    const byName = (name: string) => options.find((o) => o.textContent?.startsWith(name));

    expect(byName('TCHS Boosters')).toHaveTextContent('1 owner');
    expect(byName('Sting Soccer')).toHaveTextContent('2 owners');
    expect(byName('Nobody Yet')).toBeDisabled();
    expect(byName('Nobody Yet')).toHaveTextContent('no owner');
  });

  it('asks for an owner account before it will create', async () => {
    await openDrawer();
    fillTheRest();

    await act(async () => {
      fireEvent.click(screen.getByTestId('btn-submit-create'));
    });

    expect(screen.getByTestId('error-owner-account')).toHaveTextContent('Choose an owner account');
    expect(sent('POST', '/api/admin/direct-streams')).toHaveLength(0);
  });

  it('sends the account that was chosen', async () => {
    await openDrawer();
    fillTheRest();
    fireEvent.change(screen.getByTestId('dropdown-owner-account'), { target: { value: 'acct-b' } });

    await act(async () => {
      fireEvent.click(screen.getByTestId('btn-submit-create'));
    });

    await waitFor(() => expect(sent('POST', '/api/admin/direct-streams')).toHaveLength(1));
    expect(sent('POST', '/api/admin/direct-streams')[0]).toMatchObject({ ownerAccountId: 'acct-b', slug: 'new-team' });
  });
});

describe('the owner of an existing team page', () => {
  async function openRow() {
    await renderPage();
    fireEvent.click(screen.getByTestId('btn-expand-tchs'));
  }

  it('shows which account owns each page', async () => {
    await renderPage();

    expect(screen.getByTestId('owner-tchs')).toHaveTextContent('TCHS Boosters');
  });

  it("shows the owning account's people", async () => {
    await openRow();

    expect(screen.getByTestId('text-owner-account-tchs')).toHaveTextContent('TCHS Boosters');
    expect(screen.getByTestId('list-owner-members-tchs')).toHaveTextContent('coach@example.com · Owner');
  });

  it('offers only other accounts that have an owner', async () => {
    await openRow();

    const options = Array.from(screen.getByTestId('dropdown-move-owner-tchs').querySelectorAll('option')).map(
      (o) => o.textContent
    );

    expect(options.some((t) => t?.startsWith('Sting Soccer'))).toBe(true);
    expect(options.some((t) => t?.startsWith('TCHS Boosters'))).toBe(false);
    expect(options.some((t) => t?.startsWith('Nobody Yet'))).toBe(false);
  });

  it('needs a destination and a second click before it moves anything', async () => {
    await openRow();

    expect(screen.getByTestId('btn-move-owner-tchs')).toBeDisabled();

    fireEvent.change(screen.getByTestId('dropdown-move-owner-tchs'), { target: { value: 'acct-b' } });
    fireEvent.click(screen.getByTestId('btn-move-owner-tchs'));

    expect(screen.getByTestId('confirm-move-owner-tchs')).toHaveTextContent('Sting Soccer');
    expect(sent('PATCH', '/api/admin/direct-streams/page-1')).toHaveLength(0);
  });

  it('moves the page once confirmed, and reloads the list', async () => {
    await openRow();
    fireEvent.change(screen.getByTestId('dropdown-move-owner-tchs'), { target: { value: 'acct-b' } });
    fireEvent.click(screen.getByTestId('btn-move-owner-tchs'));
    const listCallsBefore = api.mock.calls.filter(([p]) => String(p).startsWith('/api/admin/direct-streams?')).length;

    await act(async () => {
      fireEvent.click(screen.getByTestId('btn-confirm-move-owner-tchs'));
    });

    expect(sent('PATCH', '/api/admin/direct-streams/page-1')).toEqual([{ ownerAccountId: 'acct-b' }]);
    const listCallsAfter = api.mock.calls.filter(([p]) => String(p).startsWith('/api/admin/direct-streams?')).length;
    expect(listCallsAfter).toBeGreaterThan(listCallsBefore);
  });

  it('cancelling the confirmation changes nothing', async () => {
    await openRow();
    fireEvent.change(screen.getByTestId('dropdown-move-owner-tchs'), { target: { value: 'acct-b' } });
    fireEvent.click(screen.getByTestId('btn-move-owner-tchs'));

    fireEvent.click(screen.getByTestId('btn-cancel-move-owner-tchs'));

    expect(screen.queryByTestId('confirm-move-owner-tchs')).not.toBeInTheDocument();
    expect(sent('PATCH', '/api/admin/direct-streams/page-1')).toHaveLength(0);
  });
});
