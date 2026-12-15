'use client';

import { sportRegistry } from '@fieldview/data-model';
import { useRouter } from 'next/navigation';
import { Fragment, useCallback, useEffect, useState } from 'react';

import { DirectStreamLink } from '@/components/DirectStreamLink';
import { SeasonPassPanel } from '@/components/SeasonPassPanel';
import { TeamGamesPanel } from '@/components/TeamGamesPanel';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ErrorBanner } from '@/components/v2/ErrorBanner';
import { apiClient, type OwnerLevel, type OwnerPaymentsStatus } from '@/lib/api-client';
import { isPaymentsReady, isPaywallToggleDisabled } from '@/lib/owner-payments-readiness';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4301';

type DirectStream = {
  id: string;
  slug: string;
  title: string;
  status: string;
  streamUrl?: string;
  scheduledStartAt?: string;
  paywallEnabled: boolean;
  priceInCents: number;
  chatEnabled: boolean;
  scoreboardEnabled: boolean;
  listed: boolean;
  createdAt: string;
};

/** Team page address from the team name (`Sting WTX Quinn 2009` → `sting-wtx-quinn-2009`). */
function suggestTeamSlug(title: string): string {
  return title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

function centsToUsd(cents: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString();
}

const STATUS_COLORS: Record<string, string> = {
  active: 'bg-green-100 text-green-700',
  archived: 'bg-yellow-100 text-yellow-700',
  deleted: 'bg-red-100 text-red-700',
};

async function ownerApi<TResponse>(
  endpoint: string,
  token: string,
  options?: { method?: string; body?: unknown }
): Promise<TResponse> {
  const method = options?.method || (options?.body ? 'POST' : 'GET');
  const res = await fetch(`${API_URL}${endpoint}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: options?.body ? JSON.stringify(options.body) : undefined,
  });

  if (!res.ok) {
    const json = (await res.json().catch(() => null)) as {
      error?: { code?: string; message?: string };
    } | null;
    const err = new Error(json?.error?.message || `Request failed (${res.status})`) as Error & {
      code?: string;
    };
    err.code = json?.error?.code;
    throw err;
  }

  return (await res.json()) as TResponse;
}

export default function OwnerDirectStreamsPage() {
  const router = useRouter();
  const [authenticated, setAuthenticated] = useState(false);
  const [ownerToken, setOwnerToken] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [streams, setStreams] = useState<DirectStream[]>([]);
  const [statusFilter, setStatusFilter] = useState('active');

  // Edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editStreamUrl, setEditStreamUrl] = useState('');
  const [editScheduledAt, setEditScheduledAt] = useState('');
  const [editChat, setEditChat] = useState(true);
  const [editScoreboard, setEditScoreboard] = useState(false);
  const [editPaywall, setEditPaywall] = useState(false);
  const [editPrice, setEditPrice] = useState(0);
  const [editListed, setEditListed] = useState(true);
  const [saving, setSaving] = useState(false);
  const [paymentsStatus, setPaymentsStatus] = useState<OwnerPaymentsStatus | null>(null);
  const [paymentsNotConnectedError, setPaymentsNotConnectedError] = useState<string | null>(null);
  // A Manager runs games and links; only an Owner sets prices and paywalls. The server
  // enforces it either way; this keeps the controls out of a Manager's way.
  const [ownerLevel, setOwnerLevel] = useState<OwnerLevel | null>(null);
  const isManager = ownerLevel === 'manager';

  // Create drawer
  const [showCreate, setShowCreate] = useState(false);
  const [newSlug, setNewSlug] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newStreamUrl, setNewStreamUrl] = useState('');
  const [newSport, setNewSport] = useState('soccer');
  const [slugTouched, setSlugTouched] = useState(false);
  const [creating, setCreating] = useState(false);

  // Archive
  const [archivingId, setArchivingId] = useState<string | null>(null);

  const fetchStreams = useCallback(async () => {
    const token = localStorage.getItem('owner_token');
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const resp = await ownerApi<{ streams: DirectStream[] }>(
        `/api/owners/direct-streams?status=${statusFilter}`,
        token
      );
      setStreams(resp.streams);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load streams');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    const token = localStorage.getItem('owner_token');
    const expires = localStorage.getItem('owner_token_expires');
    if (!token || (expires && new Date(expires) < new Date())) {
      router.replace('/owners/login');
      return;
    }
    setOwnerToken(token);
    setAuthenticated(true);
  }, [router]);

  const fetchPaymentsStatus = useCallback(async () => {
    const token = localStorage.getItem('owner_token');
    if (!token) return;
    try {
      setPaymentsStatus(await apiClient.ownerPaymentsStatus(token));
    } catch {
      setPaymentsStatus(null);
    }
  }, []);

  const fetchOwnerLevel = useCallback(async () => {
    const token = localStorage.getItem('owner_token');
    if (!token) return;
    try {
      setOwnerLevel((await apiClient.ownerTeam(token)).you.level);
    } catch {
      setOwnerLevel(null);
    }
  }, []);

  useEffect(() => {
    if (authenticated) {
      void fetchStreams();
      void fetchPaymentsStatus();
      void fetchOwnerLevel();
    }
  }, [authenticated, fetchStreams, fetchPaymentsStatus, fetchOwnerLevel]);

  const paymentsReady = paymentsStatus ? isPaymentsReady(paymentsStatus) : false;

  function startEdit(s: DirectStream) {
    if (editingId === s.id) { setEditingId(null); return; }
    setEditingId(s.id);
    setEditTitle(s.title);
    setEditStreamUrl(s.streamUrl || '');
    setEditScheduledAt(s.scheduledStartAt ? new Date(s.scheduledStartAt).toISOString().slice(0, 16) : '');
    setEditChat(s.chatEnabled);
    setEditScoreboard(s.scoreboardEnabled);
    setEditPaywall(s.paywallEnabled);
    setEditPrice(s.priceInCents);
    setEditListed(s.listed);
  }

  async function handleSave() {
    if (!editingId) return;
    const token = localStorage.getItem('owner_token');
    if (!token) return;
    setSaving(true);
    setError(null);
    setPaymentsNotConnectedError(null);
    try {
      await ownerApi(`/api/owners/direct-streams/${editingId}`, token, {
        method: 'PATCH',
        body: {
          title: editTitle.trim(),
          streamUrl: editStreamUrl.trim() || null,
          scheduledStartAt: editScheduledAt ? new Date(editScheduledAt).toISOString() : null,
          chatEnabled: editChat,
          scoreboardEnabled: editScoreboard,
          // A Manager's request must not carry money fields: the server refuses them.
          ...(isManager ? {} : { paywallEnabled: editPaywall, priceInCents: editPrice }),
          listed: editListed,
        },
      });
      setEditingId(null);
      await fetchStreams();
    } catch (e) {
      const err = e as Error & { code?: string };
      if (err.code === 'PAYMENTS_NOT_CONNECTED') {
        setPaymentsNotConnectedError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Failed to update stream');
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleCreate() {
    const token = localStorage.getItem('owner_token');
    if (!token) return;
    setCreating(true);
    setError(null);
    try {
      await ownerApi('/api/owners/direct-streams', token, {
        body: {
          slug: newSlug.trim().toLowerCase(),
          title: newTitle.trim(),
          adminPassword: newPassword,
          streamUrl: newStreamUrl.trim() || undefined,
          chatEnabled: true,
          scoreboardEnabled: true,
          sport: newSport,
        },
      });
      setShowCreate(false);
      setNewSlug('');
      setNewTitle('');
      setNewPassword('');
      setNewStreamUrl('');
      setNewSport('soccer');
      setSlugTouched(false);
      await fetchStreams();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to create stream');
    } finally {
      setCreating(false);
    }
  }

  async function handleArchive(id: string) {
    const token = localStorage.getItem('owner_token');
    if (!token) return;
    setArchivingId(id);
    setError(null);
    try {
      await ownerApi(`/api/owners/direct-streams/${id}/archive`, token, { method: 'POST', body: {} });
      await fetchStreams();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to archive stream');
    } finally {
      setArchivingId(null);
    }
  }

  function logout() {
    localStorage.removeItem('owner_token');
    localStorage.removeItem('owner_token_expires');
    router.push('/owners/login');
  }

  if (!authenticated) {
    return <div className="min-h-screen bg-background flex items-center justify-center"><p>Loading…</p></div>;
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-10 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="container mx-auto max-w-6xl px-4 sm:px-6 py-3 sm:py-4">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-semibold truncate">Team pages</h1>
              <p className="text-xs sm:text-sm text-muted-foreground hidden sm:block">One page for the team. Add a game, then hand out that game's link.</p>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={() => router.push('/owners/dashboard')}>Dashboard</Button>
              <Button variant="outline" onClick={logout} aria-label="Sign out" className="shrink-0">
                <span className="hidden sm:inline">Sign out</span>
                <span className="sm:hidden">✕</span>
              </Button>
            </div>
          </div>
        </div>
      </header>

      <main className="container mx-auto max-w-6xl px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-2">
            <Label htmlFor="ds-status" className="text-sm">Status:</Label>
            <select
              id="ds-status"
              className="border rounded px-2 py-1 text-sm bg-background"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="active">Active</option>
              <option value="archived">Archived</option>
              <option value="all">All</option>
            </select>
            <span className="text-sm text-muted-foreground">{streams.length} team page{streams.length !== 1 ? 's' : ''}</span>
          </div>
          <Button
            type="button"
            onClick={() => setShowCreate(!showCreate)}
            data-testid="btn-toggle-create-team-page"
          >
            {showCreate ? 'Cancel' : '+ Create team page'}
          </Button>
        </div>

        {showCreate && (
          <Card data-testid="form-create-team-page">
            <CardHeader>
              <CardTitle>Create team page</CardTitle>
              <CardDescription>Parents open games from this page. You add each game under it.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 max-w-2xl">
                <div className="space-y-1">
                  <Label htmlFor="new-title">Team name</Label>
                  <Input
                    id="new-title"
                    data-testid="input-team-name"
                    placeholder="Sting WTX Quinn 2009"
                    value={newTitle}
                    onChange={(e) => {
                      const title = e.target.value;
                      setNewTitle(title);
                      if (!slugTouched) setNewSlug(suggestTeamSlug(title));
                    }}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="new-slug">Team page link</Label>
                  <Input
                    id="new-slug"
                    data-testid="input-team-slug"
                    placeholder="sting-wtx-quinn-2009"
                    value={newSlug}
                    onChange={(e) => {
                      setSlugTouched(true);
                      setNewSlug(e.target.value);
                    }}
                  />
                  <p className="text-xs text-muted-foreground">Lowercase letters, numbers, and hyphens. Suggested from the team name.</p>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="new-password">Helper password</Label>
                  <Input
                    id="new-password"
                    data-testid="input-helper-password"
                    type="password"
                    placeholder="Min 8 characters"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">For you and helpers on game day. Parents never see this.</p>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="new-stream-url">Stream URL (optional)</Label>
                  <Input id="new-stream-url" type="url" placeholder="https://stream.mux.com/..." value={newStreamUrl} onChange={(e) => setNewStreamUrl(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="new-sport">Sport</Label>
                  <select
                    id="new-sport"
                    data-testid="dropdown-sport"
                    className="w-full border rounded px-2 py-2 text-sm bg-background"
                    value={newSport}
                    onChange={(e) => setNewSport(e.target.value)}
                  >
                    {sportRegistry.listSports().map((s) => (
                      <option key={s.id} value={s.id}>{s.displayName}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="mt-4">
                <Button
                  type="button"
                  data-testid="btn-create-team-page"
                  onClick={handleCreate}
                  disabled={creating || !newSlug.trim() || !newTitle.trim() || newPassword.length < 8}
                >
                  {creating ? 'Creating…' : 'Create team page'}
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {loading ? (
          <div className="text-center py-12">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto"></div>
            <p className="mt-4 text-muted-foreground">Loading streams…</p>
          </div>
        ) : streams.length === 0 ? (
          <Card>
            <CardContent className="py-8">
              <p className="text-sm text-muted-foreground text-center">No team pages yet.</p>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-sm" data-testid="table-direct-streams">
                  <thead>
                    <tr className="border-b">
                      <th className="text-left py-2 px-3 font-medium">Link</th>
                      <th className="text-left py-2 px-3 font-medium">Title</th>
                      <th className="text-left py-2 px-3 font-medium hidden md:table-cell">Scheduled</th>
                      <th className="text-left py-2 px-3 font-medium">Status</th>
                      <th className="text-center py-2 px-3 font-medium hidden sm:table-cell">Features</th>
                      <th className="text-right py-2 px-3 font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {streams.map((s, idx) => (
                      <Fragment key={s.id}>
                        <tr
                          className={`${idx % 2 === 0 ? 'bg-muted/30' : ''} cursor-pointer hover:bg-muted/50 transition-colors`}
                          onClick={() => startEdit(s)}
                          data-testid={`row-direct-stream-${s.slug}`}
                        >
                          <td className="py-2 px-3">
                            <DirectStreamLink slug={s.slug} copyable={s.status === 'active'} />
                          </td>
                          <td className="py-2 px-3 font-medium">{s.title}</td>
                          <td className="py-2 px-3 hidden md:table-cell text-muted-foreground">{s.scheduledStartAt ? formatDate(s.scheduledStartAt) : '—'}</td>
                          <td className="py-2 px-3">
                            <span className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${STATUS_COLORS[s.status] || 'bg-gray-100'}`}>{s.status}</span>
                          </td>
                          <td className="py-2 px-3 text-center hidden sm:table-cell text-xs">
                            {s.chatEnabled ? '💬' : ''} {s.scoreboardEnabled ? '📊' : ''} {s.paywallEnabled ? `💰${centsToUsd(s.priceInCents)}` : ''}
                          </td>
                          <td className="py-2 px-3 text-right">
                            {s.status === 'active' && (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="text-yellow-600"
                                disabled={archivingId === s.id}
                                onClick={(e) => { e.stopPropagation(); void handleArchive(s.id); }}
                              >
                                {archivingId === s.id ? '…' : 'Archive'}
                              </Button>
                            )}
                          </td>
                        </tr>
                        {s.status === 'active' && ownerToken && (
                          <tr data-testid={`row-team-games-${s.slug}`}>
                            <td colSpan={6} className="px-3 py-3 border-t bg-background" onClick={(e) => e.stopPropagation()}>
                              <TeamGamesPanel teamPageId={s.id} teamSlug={s.slug} ownerToken={ownerToken} canSetPrice={ownerLevel === 'owner'} />
                              <div className="mt-4 border-t pt-3">
                                <SeasonPassPanel
                                  teamPageId={s.id}
                                  teamSlug={s.slug}
                                  ownerToken={ownerToken}
                                  canEdit={ownerLevel === 'owner'}
                                />
                              </div>
                            </td>
                          </tr>
                        )}
                        {editingId === s.id && (
                          <tr>
                            <td colSpan={6} className="px-3 py-4 border-t bg-muted/10">
                              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3 max-w-4xl">
                                <div className="space-y-1">
                                  <Label>Title</Label>
                                  <Input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} />
                                </div>
                                <div className="space-y-1 md:col-span-2">
                                  <Label>Stream URL</Label>
                                  <Input type="url" value={editStreamUrl} onChange={(e) => setEditStreamUrl(e.target.value)} placeholder="HLS or Mux URL" />
                                </div>
                                <div className="space-y-1">
                                  <Label>Scheduled Start</Label>
                                  <Input type="datetime-local" value={editScheduledAt} onChange={(e) => setEditScheduledAt(e.target.value)} />
                                </div>
                                {!isManager && (
                                  <div className="space-y-1">
                                    <Label htmlFor={`price-${s.id}`}>Price (cents)</Label>
                                    <Input
                                      id={`price-${s.id}`}
                                      type="number"
                                      min={0}
                                      value={editPrice}
                                      onChange={(e) => setEditPrice(Number(e.target.value))}
                                      disabled={!paymentsReady}
                                      data-testid="input-price-cents"
                                    />
                                  </div>
                                )}
                                <div className="space-y-3 pt-2">
                                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={editChat} onChange={(e) => setEditChat(e.target.checked)} /> Chat</label>
                                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={editScoreboard} onChange={(e) => setEditScoreboard(e.target.checked)} /> Scoreboard</label>
                                  {!isManager && (
                                    <label className="flex items-center gap-2 text-sm">
                                      <input
                                        type="checkbox"
                                        checked={editPaywall}
                                        onChange={(e) => setEditPaywall(e.target.checked)}
                                        disabled={isPaywallToggleDisabled(paymentsReady, editPaywall)}
                                        data-testid="checkbox-paywall"
                                      />
                                      Paywall
                                    </label>
                                  )}
                                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={editListed} onChange={(e) => setEditListed(e.target.checked)} /> Listed</label>
                                  {isManager && (
                                    <p className="text-xs text-muted-foreground" data-testid="notice-owner-only-price">
                                      Only an owner can change the price or paywall.
                                    </p>
                                  )}
                                  {!isManager && !paymentsReady && (
                                    <p className="text-xs text-muted-foreground">
                                      Connect payments first{' '}
                                      <a href="/owners/payments" className="text-primary underline" data-testid="hint-connect-payments">
                                        Set up payments
                                      </a>
                                    </p>
                                  )}
                                  {paymentsNotConnectedError && (
                                    <p
                                      role="alert"
                                      data-testid="error-payments-not-connected"
                                      className="text-xs text-red-600"
                                    >
                                      {paymentsNotConnectedError}
                                    </p>
                                  )}
                                </div>
                              </div>
                              <div className="flex gap-2 mt-4">
                                <Button onClick={handleSave} disabled={saving}>{saving ? 'Saving…' : 'Save Changes'}</Button>
                                <Button variant="ghost" onClick={() => setEditingId(null)}>Cancel</Button>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        )}
      </main>
    </div>
  );
}
