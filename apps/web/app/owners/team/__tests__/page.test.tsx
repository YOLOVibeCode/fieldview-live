/**
 * Team page: who is on the account. Owners add, change and remove people; a Manager only sees the list.
 */

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { apiClient, type OwnerTeamMember, type OwnerTeamResponse } from '@/lib/api-client';

import OwnerTeamPage from '../page';

const push = vi.fn();
// One object for every render, as in the real app: a new one each time would reload the page forever.
const router = { push, replace: vi.fn() };

vi.mock('next/navigation', () => ({
  useRouter: () => router,
}));

vi.mock('@/lib/api-client', () => ({
  apiClient: {
    ownerTeam: vi.fn(),
    ownerTeamInvite: vi.fn(),
    ownerTeamResend: vi.fn(),
    ownerTeamChangeLevel: vi.fn(),
    ownerTeamRemove: vi.fn(),
  },
}));

const team = vi.mocked(apiClient.ownerTeam);
const invite = vi.mocked(apiClient.ownerTeamInvite);
const resend = vi.mocked(apiClient.ownerTeamResend);
const changeLevel = vi.mocked(apiClient.ownerTeamChangeLevel);
const remove = vi.mocked(apiClient.ownerTeamRemove);

const store = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    clear: () => void store.clear(),
  },
});

function member(over: Partial<OwnerTeamMember> & Pick<OwnerTeamMember, 'id' | 'email'>): OwnerTeamMember {
  return {
    role: 'owner_admin',
    level: 'owner',
    status: 'active',
    createdAt: '2026-11-01T00:00:00.000Z',
    lastLoginAt: null,
    isYou: false,
    ...over,
  };
}

function teamAnswer(youLevel: 'owner' | 'manager' = 'owner'): OwnerTeamResponse {
  const me = member({ id: 'u1', email: 'coach@example.com', isYou: youLevel === 'owner', level: youLevel });
  return {
    you: { id: 'u1', email: 'coach@example.com', role: youLevel === 'owner' ? 'owner_admin' : 'owner_manager', level: youLevel },
    members: [
      me,
      member({ id: 'u2', email: 'helper@example.com', role: 'owner_manager', level: 'manager' }),
      member({ id: 'u3', email: 'soon@example.com', role: 'owner_manager', level: 'manager', status: 'invited' }),
    ],
  };
}

async function renderPage(): Promise<void> {
  await act(async () => {
    render(<OwnerTeamPage />);
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  store.clear();
  store.set('owner_token', 'tok');
  team.mockResolvedValue(teamAnswer('owner'));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('signing in', () => {
  it('sends someone with no token to the sign-in page', async () => {
    store.clear();

    await renderPage();

    expect(push).toHaveBeenCalledWith('/owners/login');
    expect(team).not.toHaveBeenCalled();
  });
});

describe('the list', () => {
  it('shows each person with a level, marks the caller, and flags who has not accepted yet', async () => {
    await renderPage();

    expect(screen.getByTestId('row-member-u1')).toHaveTextContent('coach@example.com');
    expect(screen.getByTestId('badge-you-u1')).toBeInTheDocument();
    expect(screen.queryByTestId('badge-you-u2')).not.toBeInTheDocument();
    expect(screen.getByTestId('dropdown-level-u2')).toHaveValue('manager');
    expect(screen.getByTestId('dropdown-level-u1')).toHaveValue('owner');
    expect(screen.getByTestId('badge-invited-u3')).toBeInTheDocument();
    expect(screen.queryByTestId('badge-invited-u2')).not.toBeInTheDocument();
    expect(screen.getByTestId('btn-resend-u3')).toBeInTheDocument();
    expect(screen.queryByTestId('btn-resend-u2')).not.toBeInTheDocument();
  });

  it('shows a Manager the list and nothing to change', async () => {
    team.mockResolvedValue(teamAnswer('manager'));

    await renderPage();

    expect(screen.getByTestId('row-member-u2')).toBeInTheDocument();
    expect(screen.getByTestId('note-managers-readonly')).toBeInTheDocument();
    expect(screen.queryByTestId('form-invite')).not.toBeInTheDocument();
    expect(screen.queryByTestId('btn-remove-u2')).not.toBeInTheDocument();
    expect(screen.queryByTestId('dropdown-level-u2')).not.toBeInTheDocument();
  });

  it('says so when the list cannot be loaded', async () => {
    team.mockRejectedValue(new Error('Network down'));

    await renderPage();

    expect(screen.getByTestId('error-team')).toHaveTextContent('Network down');
  });
});

describe('inviting', () => {
  it('invites by email at the chosen level and shows the new person', async () => {
    invite.mockResolvedValue({
      member: member({ id: 'u4', email: 'new@example.com', role: 'owner_manager', level: 'manager', status: 'invited' }),
      emailSent: true,
    });
    await renderPage();

    fireEvent.change(screen.getByTestId('input-invite-email'), { target: { value: 'new@example.com' } });
    fireEvent.change(screen.getByTestId('dropdown-invite-level'), { target: { value: 'manager' } });
    await act(async () => {
      fireEvent.click(screen.getByTestId('btn-send-invite'));
    });

    expect(invite).toHaveBeenCalledWith('tok', { email: 'new@example.com', level: 'manager' });
    expect(screen.getByTestId('row-member-u4')).toBeInTheDocument();
    expect(screen.getByTestId('notice-team')).toHaveTextContent('new@example.com');
    expect(screen.getByTestId('input-invite-email')).toHaveValue('');
  });

  it('says what to do when the email could not be sent', async () => {
    invite.mockResolvedValue({
      member: member({ id: 'u4', email: 'new@example.com', role: 'owner_manager', level: 'manager', status: 'invited' }),
      emailSent: false,
    });
    await renderPage();

    fireEvent.change(screen.getByTestId('input-invite-email'), { target: { value: 'new@example.com' } });
    await act(async () => {
      fireEvent.click(screen.getByTestId('btn-send-invite'));
    });

    expect(screen.getByTestId('notice-team')).toHaveTextContent(/didn.t send/i);
    expect(screen.getByTestId('row-member-u4')).toBeInTheDocument();
  });

  it('needs an email before it sends', async () => {
    await renderPage();

    expect(screen.getByTestId('btn-send-invite')).toBeDisabled();
  });

  it('shows the refusal, such as an email that already has a login', async () => {
    invite.mockRejectedValue(new Error('That person is already on this account.'));
    await renderPage();

    fireEvent.change(screen.getByTestId('input-invite-email'), { target: { value: 'helper@example.com' } });
    await act(async () => {
      fireEvent.click(screen.getByTestId('btn-send-invite'));
    });

    expect(screen.getByTestId('error-team')).toHaveTextContent('already on this account');
  });
});

describe('changing a level', () => {
  it('turns a manager into an owner', async () => {
    changeLevel.mockResolvedValue({ member: member({ id: 'u2', email: 'helper@example.com', level: 'owner' }) });
    await renderPage();

    await act(async () => {
      fireEvent.change(screen.getByTestId('dropdown-level-u2'), { target: { value: 'owner' } });
    });

    expect(changeLevel).toHaveBeenCalledWith('tok', 'u2', 'owner');
    expect(screen.getByTestId('dropdown-level-u2')).toHaveValue('owner');
  });

  it('keeps the old level and shows why when the last owner cannot step down', async () => {
    changeLevel.mockRejectedValue(new Error('An account needs at least one owner. Make someone else an owner first.'));
    await renderPage();

    await act(async () => {
      fireEvent.change(screen.getByTestId('dropdown-level-u1'), { target: { value: 'manager' } });
    });

    expect(screen.getByTestId('error-team')).toHaveTextContent('at least one owner');
    expect(screen.getByTestId('dropdown-level-u1')).toHaveValue('owner');
  });
});

describe('removing', () => {
  it('asks first, then removes the person from the list', async () => {
    remove.mockResolvedValue({ removed: true });
    await renderPage();

    fireEvent.click(screen.getByTestId('btn-remove-u2'));
    expect(remove).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(screen.getByTestId('btn-confirm-remove-u2'));
    });

    expect(remove).toHaveBeenCalledWith('tok', 'u2');
    await waitFor(() => expect(screen.queryByTestId('row-member-u2')).not.toBeInTheDocument());
  });

  it('lets someone change their mind', async () => {
    await renderPage();

    fireEvent.click(screen.getByTestId('btn-remove-u2'));
    fireEvent.click(screen.getByTestId('btn-cancel-remove-u2'));

    expect(screen.queryByTestId('btn-confirm-remove-u2')).not.toBeInTheDocument();
    expect(remove).not.toHaveBeenCalled();
  });

  it('signs you out when you remove yourself', async () => {
    remove.mockResolvedValue({ removed: true });
    await renderPage();

    fireEvent.click(screen.getByTestId('btn-remove-u1'));
    await act(async () => {
      fireEvent.click(screen.getByTestId('btn-confirm-remove-u1'));
    });

    expect(store.has('owner_token')).toBe(false);
    expect(push).toHaveBeenCalledWith('/owners/login');
  });

  it('shows why the last owner cannot be removed', async () => {
    remove.mockRejectedValue(new Error('An account needs at least one owner.'));
    await renderPage();

    fireEvent.click(screen.getByTestId('btn-remove-u1'));
    await act(async () => {
      fireEvent.click(screen.getByTestId('btn-confirm-remove-u1'));
    });

    expect(screen.getByTestId('error-team')).toHaveTextContent('at least one owner');
    expect(screen.getByTestId('row-member-u1')).toBeInTheDocument();
  });
});

describe('resending', () => {
  it('sends the invitation again', async () => {
    resend.mockResolvedValue({ emailSent: true });
    await renderPage();

    await act(async () => {
      fireEvent.click(screen.getByTestId('btn-resend-u3'));
    });

    expect(resend).toHaveBeenCalledWith('tok', 'u3');
    expect(screen.getByTestId('notice-team')).toHaveTextContent('soon@example.com');
  });
});
