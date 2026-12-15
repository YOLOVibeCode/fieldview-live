'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { ErrorBanner } from '@/components/v2/ErrorBanner';

import {
  markMagicLinkStarted,
  releaseMagicLinkToken,
  takeMagicLinkToken,
} from './readMagicLinkToken';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4301';

export default function OwnerMagicLinkPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = takeMagicLinkToken();

    if (!token) {
      setLoading(false);
      setError('This sign-in link is missing a token. Request a new one.');
      return;
    }

    // A fresh link always wins over whatever login this browser already holds: it may be
    // expired or belong to another account. The old login stays if the link fails.
    if (!markMagicLinkStarted(token)) return;

    void (async () => {
      setLoading(true);
      try {
        const response = await fetch(`${API_URL}/api/auth/magic-link/consume`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token }),
        });
        if (!response.ok) {
          const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
          throw new Error(body?.error?.message || 'This sign-in link is invalid or has expired.');
        }
        const data = (await response.json()) as { token: { token: string; expiresAt: string } };
        localStorage.setItem('owner_token', data.token.token);
        localStorage.setItem('owner_token_expires', data.token.expiresAt);
        router.replace('/owners/dashboard');
      } catch (err) {
        releaseMagicLinkToken(token);
        setError(err instanceof Error ? err.message : 'This sign-in link is invalid or has expired.');
        setLoading(false);
      }
    })();
  }, [router]);

  return (
    <div className="min-h-screen flex items-center justify-center px-4 sm:px-6 py-8 sm:py-12 gradient-primary">
      <div
        className="w-full max-w-md rounded-lg bg-card p-6 shadow-lg"
        data-testid="card-magic-link"
        data-loading={loading}
      >
        <h1 className="text-xl sm:text-2xl font-semibold text-center mb-4">Signing you in</h1>
        {loading && (
          <p data-testid="loading-magic-link" className="text-sm text-muted-foreground text-center">
            Checking your sign-in link…
          </p>
        )}
        {error && (
          <>
            <ErrorBanner message={error} data-testid="error-magic-link" />
            <p className="text-sm text-center mt-4">
              <Link href="/owners/login" className="text-primary font-medium hover:underline" data-testid="link-back-to-login">
                Back to sign in
              </Link>
            </p>
          </>
        )}
      </div>
    </div>
  );
}
