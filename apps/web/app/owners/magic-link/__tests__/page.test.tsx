import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import OwnerMagicLinkPage from '../page';
import { resetMagicLinkTokenState } from '../readMagicLinkToken';

const store = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  },
});

const replace = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace }),
}));

describe('OwnerMagicLinkPage', () => {
  beforeEach(() => {
    replace.mockReset();
    store.clear();
    resetMagicLinkTokenState();
    vi.stubGlobal('fetch', vi.fn());
    window.history.replaceState(null, '', '/owners/magic-link');
    window.location.hash = '';
  });

  it('consumes the hash token, clears the hash, and stores the session', async () => {
    window.location.hash = '#token=raw-token';
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({
          account: { id: 'acct-1' },
          token: { token: 'jwt-owner', expiresAt: '2026-12-18T00:00:00.000Z' },
        }),
    });

    render(<OwnerMagicLinkPage />);

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/owners/dashboard'));
    expect(window.location.hash).toBe('');
    expect(window.localStorage.getItem('owner_token')).toBe('jwt-owner');
    expect(fetch).toHaveBeenCalledWith(
      expect.stringMatching(/\/api\/auth\/magic-link\/consume$/),
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ token: 'raw-token' }),
      })
    );
  });

  it('signs in as the person the link was sent to, replacing an older sign-in on this device', async () => {
    store.set('owner_token', 'jwt-other-account');
    store.set('owner_token_expires', '2026-12-01T00:00:00.000Z');
    window.location.hash = '#token=raw-token';
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({
          account: { id: 'acct-1' },
          token: { token: 'jwt-owner', expiresAt: '2026-12-18T00:00:00.000Z' },
        }),
    });

    render(<OwnerMagicLinkPage />);

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/owners/dashboard'));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem('owner_token')).toBe('jwt-owner');
    expect(window.localStorage.getItem('owner_token_expires')).toBe('2026-12-18T00:00:00.000Z');
  });

  it('keeps the older sign-in when the link does not work', async () => {
    store.set('owner_token', 'jwt-other-account');
    window.location.hash = '#token=spent';
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      json: () => Promise.resolve({ error: { message: 'This sign-in link is invalid or has expired.' } }),
    });

    render(<OwnerMagicLinkPage />);

    await waitFor(() => expect(screen.getByTestId('error-magic-link')).toBeInTheDocument());
    expect(window.localStorage.getItem('owner_token')).toBe('jwt-other-account');
  });

  it('shows an error and a login link when the token is missing', async () => {
    render(<OwnerMagicLinkPage />);

    await waitFor(() => expect(screen.getByTestId('error-magic-link')).toBeInTheDocument());
    expect(screen.getByTestId('link-back-to-login')).toHaveAttribute('href', '/owners/login');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('shows an error when consume fails', async () => {
    window.location.hash = '#token=spent';
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      json: () => Promise.resolve({ error: { message: 'This sign-in link is invalid or has expired.' } }),
    });

    render(<OwnerMagicLinkPage />);

    await waitFor(() =>
      expect(screen.getByTestId('error-magic-link')).toHaveTextContent(/invalid or has expired/i)
    );
  });
});
