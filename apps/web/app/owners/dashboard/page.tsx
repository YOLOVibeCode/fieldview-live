'use client';

import { platformFeePercentLabel } from '@fieldview/data-model';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';

import { DirectStreamLink } from '@/components/DirectStreamLink';
import { PlatformAnnouncements } from '@/components/v2/PlatformAnnouncements';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  apiClient,
  type OwnerDirectStreamSummary,
  type OwnerEarningsTotals,
  type OwnerLevel,
  type OwnerPaymentsStatus,
} from '@/lib/api-client';
import {
  getPaymentsBadgeLabel,
  getPaymentsReadinessPhase,
} from '@/lib/owner-payments-readiness';

/** How many game pages the dashboard lists; the rest are on the Direct Streams page. */
const DASHBOARD_PAGE_LIMIT = 5;

function formatCurrency(cents: number, currency = 'USD'): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100);
}

function DashboardInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [authenticated, setAuthenticated] = useState(false);
  const [paymentsStatus, setPaymentsStatus] = useState<OwnerPaymentsStatus | null>(null);
  const [earningsTotals, setEarningsTotals] = useState<OwnerEarningsTotals | null>(null);
  const [earningsLoading, setEarningsLoading] = useState(false);
  const [showConnectedToast, setShowConnectedToast] = useState(false);
  // What this login may do. A manager sees games and streams, not payments or earnings.
  // Unknown (null) is treated as an owner: the API refuses what a manager may not do anyway.
  const [ownerLevel, setOwnerLevel] = useState<OwnerLevel | null>(null);
  // The text commands card shows only once the API says this account has the feature.
  const [textCommandsEnabled, setTextCommandsEnabled] = useState(false);
  // The coach's game pages, newest first; null until the list arrives.
  const [directStreams, setDirectStreams] = useState<OwnerDirectStreamSummary[] | null>(null);
  const [directStreamsFailed, setDirectStreamsFailed] = useState(false);

  const fetchDirectStreams = useCallback(async () => {
    const token = localStorage.getItem('owner_token');
    if (!token) return;
    try {
      const { streams } = await apiClient.ownerDirectStreams(token);
      setDirectStreams(streams);
      setDirectStreamsFailed(false);
    } catch {
      setDirectStreams(null);
      setDirectStreamsFailed(true);
    }
  }, []);

  const fetchPaymentsStatus = useCallback(async () => {
    const token = localStorage.getItem('owner_token');
    if (!token) return;
    try {
      setPaymentsStatus(await apiClient.ownerPaymentsStatus(token));
    } catch {
      setPaymentsStatus(null);
    }
  }, []);

  const fetchEarnings = useCallback(async () => {
    const token = localStorage.getItem('owner_token');
    if (!token) return;
    setEarningsLoading(true);
    try {
      const ledger = await apiClient.ownerLedger(token);
      setEarningsTotals(ledger.totals);
    } catch {
      setEarningsTotals(null);
    } finally {
      setEarningsLoading(false);
    }
  }, []);

  const fetchLevelThenEarnings = useCallback(async () => {
    const token = localStorage.getItem('owner_token');
    if (!token) return;
    let level: OwnerLevel | null = null;
    try {
      level = (await apiClient.ownerTeam(token)).you.level;
    } catch {
      level = null;
    }
    setOwnerLevel(level);
    if (level !== 'manager') {
      await fetchEarnings();
    }
  }, [fetchEarnings]);

  const fetchTextCommands = useCallback(async () => {
    const token = localStorage.getItem('owner_token');
    if (!token) return;
    try {
      const status = await apiClient.ownerTextCommands(token);
      setTextCommandsEnabled(status.enabled === true);
    } catch {
      setTextCommandsEnabled(false);
    }
  }, []);

  useEffect(() => {
    const token = localStorage.getItem('owner_token');
    const expires = localStorage.getItem('owner_token_expires');

    if (!token || !expires) {
      router.replace('/owners/login');
      return;
    }

    if (new Date(expires) < new Date()) {
      localStorage.removeItem('owner_token');
      localStorage.removeItem('owner_token_expires');
      router.replace('/owners/login');
      return;
    }

    setAuthenticated(true);

    if (searchParams.get('payments_connected') === 'true') {
      setShowConnectedToast(true);
    }
  }, [router, searchParams]);

  useEffect(() => {
    if (authenticated) {
      void fetchDirectStreams();
      void fetchPaymentsStatus();
      void fetchLevelThenEarnings();
      void fetchTextCommands();
    }
  }, [authenticated, fetchDirectStreams, fetchPaymentsStatus, fetchLevelThenEarnings, fetchTextCommands]);

  useEffect(() => {
    if (authenticated && searchParams.get('payments_connected') === 'true') {
      void fetchPaymentsStatus();
    }
  }, [authenticated, searchParams, fetchPaymentsStatus]);

  function handleLogout() {
    localStorage.removeItem('owner_token');
    localStorage.removeItem('owner_token_expires');
    router.push('/owners/login');
  }

  if (!authenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4">
        <div className="text-center space-y-4">
          <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm sm:text-base text-muted-foreground">Redirecting to login...</p>
        </div>
      </div>
    );
  }

  const badgeLabel = paymentsStatus
    ? getPaymentsBadgeLabel(getPaymentsReadinessPhase(paymentsStatus))
    : 'Not started';

  const isManager = ownerLevel === 'manager';
  const directStreamsLoading = directStreams === null && !directStreamsFailed;
  const noDirectStreams = directStreams !== null && directStreams.length === 0;
  const shownDirectStreams = directStreams?.slice(0, DASHBOARD_PAGE_LIMIT) ?? [];
  const moreDirectStreams = directStreams ? directStreams.length - shownDirectStreams.length : 0;

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-10 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="container mx-auto px-4 sm:px-6 py-3 sm:py-4">
          <div className="flex justify-between items-center gap-4">
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-bold truncate">Owner Dashboard</h1>
              <p className="text-xs sm:text-sm text-muted-foreground hidden sm:block">Manage your streams and watch links</p>
            </div>
            <Button
              variant="outline"
              onClick={handleLogout}
              data-testid="btn-logout"
              aria-label="Logout"
              className="shrink-0"
            >
              <span className="hidden sm:inline">Sign out</span>
              <span className="sm:hidden">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3 3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                </svg>
              </span>
            </Button>
          </div>
        </div>
      </header>

      {/* News from FieldView (posted by the super admin) */}
      <PlatformAnnouncements />

      <main className="container mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {showConnectedToast && (
          <div
            data-testid="toast-payments-connected"
            className="rounded-lg bg-success/15 border border-success/40 p-4 text-foreground text-sm flex items-start justify-between gap-4"
            role="status"
          >
            <span>Payouts connected successfully!</span>
            <button
              type="button"
              onClick={() => setShowConnectedToast(false)}
              className="text-foreground/80 hover:text-foreground font-medium shrink-0"
              aria-label="Dismiss notification"
              data-testid="btn-dismiss-payments-connected"
            >
              Dismiss
            </button>
          </div>
        )}

        <div className="grid gap-4 sm:gap-6 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
          <Card className="card-interactive sm:col-span-2 lg:col-span-3" data-testid="card-direct-streams">
            <CardHeader className="pb-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                  <svg className="w-5 h-5 sm:w-6 sm:h-6 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
                <div>
                  <CardTitle className="text-base sm:text-lg">Team pages</CardTitle>
                  <CardDescription className="text-xs sm:text-sm">One page for the team. Add a game, then hand out that game's link.</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="pt-0 space-y-3">
              <ol className="list-decimal list-inside text-sm space-y-1" data-testid="list-getting-started">
                <li>
                  <a href="/owners/direct-streams" className="text-primary font-medium hover:underline" data-testid="link-start-team-page">
                    Make your team page
                  </a>
                </li>
                <li>
                  <a href="/owners/camera-sources" className="text-primary font-medium hover:underline" data-testid="link-start-veo">
                    Connect Veo
                  </a>
                </li>
                <li>
                  <a href="/owners/direct-streams" className="text-primary font-medium hover:underline" data-testid="link-start-first-game">
                    Add your first game
                  </a>
                </li>
              </ol>
              {directStreamsLoading && (
                <p
                  className="text-xs sm:text-sm text-muted-foreground"
                  data-testid="loading-direct-streams"
                  aria-live="polite"
                >
                  Loading your links…
                </p>
              )}
              {directStreamsFailed && (
                <p
                  className="text-xs sm:text-sm text-muted-foreground"
                  data-testid="error-direct-streams"
                  role="status"
                >
                  Your links could not be loaded. Open Team pages to see them.
                </p>
              )}
              {noDirectStreams && (
                <p
                  className="text-xs sm:text-sm text-muted-foreground"
                  data-testid="empty-direct-streams"
                  role="status"
                >
                  No game pages yet. Make one, then share its link with your viewers.
                </p>
              )}
              {shownDirectStreams.length > 0 && (
                <ul className="divide-y rounded-md border">
                  {shownDirectStreams.map((stream) => (
                    <li
                      key={stream.id}
                      className="flex flex-col gap-1 px-3 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                      data-testid={`row-direct-link-${stream.slug}`}
                    >
                      <span className="text-sm font-medium truncate">{stream.title}</span>
                      <DirectStreamLink slug={stream.slug} className="sm:justify-end" />
                    </li>
                  ))}
                </ul>
              )}
              {moreDirectStreams > 0 && (
                <p className="text-xs text-muted-foreground" data-testid="text-more-direct-streams">
                  {moreDirectStreams} more on the Team pages screen
                </p>
              )}
              <div>
                <a
                  href="/owners/direct-streams"
                  className="inline-flex items-center gap-1 text-sm sm:text-base text-primary font-medium hover:underline"
                  data-testid="link-direct-streams"
                >
                  {noDirectStreams ? 'Create a team page' : 'Manage team pages'}
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                </a>
              </div>
            </CardContent>
          </Card>

          {!isManager && (
            <Card className="card-interactive" data-testid="card-payments">
              <CardHeader className="pb-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                    <svg className="w-5 h-5 sm:w-6 sm:h-6 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                  </div>
                  <div>
                    <CardTitle className="text-base sm:text-lg">Payments</CardTitle>
                    <CardDescription className="text-xs sm:text-sm">Connect store seller &amp; receive payouts</CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="pt-0 space-y-2">
                <span
                  data-testid="status-payments-badge"
                  className="inline-flex items-center rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium"
                >
                  {badgeLabel}
                </span>
                <div>
                  <a
                    href="/owners/payments"
                    className="inline-flex items-center gap-1 text-sm sm:text-base text-primary font-medium hover:underline"
                    data-testid="link-payments"
                  >
                    Manage payments
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  </a>
                </div>
              </CardContent>
            </Card>
          )}

          <Card className="card-interactive" data-testid="card-camera-sources">
            <CardHeader className="pb-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                  <svg className="w-5 h-5 sm:w-6 sm:h-6 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.111 16.404a5.5 5.5 0 017.778 0M12 20h.01m-7.08-7.071c3.904-3.905 10.236-3.905 14.141 0M1.394 9.393c5.857-5.857 15.355-5.857 21.213 0" />
                  </svg>
                </div>
                <div>
                  <CardTitle className="text-base sm:text-lg">Streaming providers</CardTitle>
                  <CardDescription className="text-xs sm:text-sm">Connect Veo to pull in live stream links</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="pt-0">
              <a
                href="/owners/camera-sources"
                className="inline-flex items-center gap-1 text-sm sm:text-base text-primary font-medium hover:underline"
                data-testid="link-camera-sources"
              >
                Manage providers
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </a>
            </CardContent>
          </Card>

          {textCommandsEnabled && (
            <Card className="card-interactive" data-testid="card-text-commands">
              <CardHeader className="pb-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                    <svg className="w-5 h-5 sm:w-6 sm:h-6 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
                    </svg>
                  </div>
                  <div>
                    <CardTitle className="text-base sm:text-lg">Text commands</CardTitle>
                    <CardDescription className="text-xs sm:text-sm">Run game day from your phones.</CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="pt-0">
                <a
                  href="/owners/text-commands"
                  className="inline-flex items-center gap-1 text-sm sm:text-base text-primary font-medium hover:underline"
                  data-testid="link-text-commands"
                >
                  Manage text commands
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                </a>
              </CardContent>
            </Card>
          )}

          {!isManager && (
            <Card className="card-interactive" data-testid="card-earnings">
              <CardHeader className="pb-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                    <svg className="w-5 h-5 sm:w-6 sm:h-6 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                    </svg>
                  </div>
                  <div>
                    <CardTitle className="text-base sm:text-lg">Earnings</CardTitle>
                    <CardDescription className="text-xs sm:text-sm">Gross, platform fee, and your payout</CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="pt-0" data-loading={earningsLoading}>
                {earningsLoading && (
                  <p
                    className="text-xs sm:text-sm text-muted-foreground"
                    data-testid="loading-earnings"
                    aria-live="polite"
                  >
                    Loading earnings…
                  </p>
                )}
                {!earningsLoading && earningsTotals && earningsTotals.grossCents === 0 && (
                  <p
                    className="text-xs sm:text-sm text-muted-foreground"
                    data-testid="empty-earnings"
                    role="status"
                  >
                    No paid purchases yet. Earnings will appear here after your first sale.
                  </p>
                )}
                {!earningsLoading && earningsTotals && earningsTotals.grossCents > 0 && (
                  <dl className="space-y-2 text-sm">
                    <div className="flex justify-between gap-4">
                      <dt>Gross</dt>
                      <dd data-testid="earnings-gross" aria-label="Gross earnings">
                        {formatCurrency(earningsTotals.grossCents)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4 text-muted-foreground">
                      <dt>
                        Platform fee
                        {paymentsStatus?.platformFeeBps != null ? ` (${platformFeePercentLabel(paymentsStatus.platformFeeBps)})` : ''}
                      </dt>
                      <dd data-testid="earnings-platform-fee" aria-label="Platform fee">
                        {formatCurrency(earningsTotals.platformFeeCents)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4 font-medium text-primary">
                      <dt>Your payout</dt>
                      <dd data-testid="earnings-net" aria-label="Your payout">
                        {formatCurrency(earningsTotals.ownerNetCents)}
                      </dd>
                    </div>
                  </dl>
                )}
              </CardContent>
            </Card>
          )}

          <Card className="card-interactive" data-testid="card-team">
            <CardHeader className="pb-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                  <svg className="w-5 h-5 sm:w-6 sm:h-6 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                </div>
                <div>
                  <CardTitle className="text-base sm:text-lg">Team</CardTitle>
                  <CardDescription className="text-xs sm:text-sm">Who can run this account</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="pt-0">
              <a
                href="/owners/team"
                className="inline-flex items-center gap-1 text-sm sm:text-base text-primary font-medium hover:underline"
                data-testid="link-team"
              >
                {isManager ? 'See who is on the team' : 'Manage team'}
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </a>
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}

export default function OwnerDashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center px-4">
          <div className="text-center space-y-4">
            <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-sm sm:text-base text-muted-foreground">Loading dashboard...</p>
          </div>
        </div>
      }
    >
      <DashboardInner />
    </Suspense>
  );
}
