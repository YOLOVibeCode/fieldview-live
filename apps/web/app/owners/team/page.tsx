'use client';

/**
 * Team: who is on this account.
 *
 * Owners can do everything, including prices and payouts, and add or remove people. Managers can
 * schedule games, set stream links and run the scoreboard. An account always keeps one owner.
 */

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiClient, type OwnerLevel, type OwnerTeamMember, type OwnerTeamResponse } from '@/lib/api-client';

const LEVEL_LABEL: Record<OwnerLevel, string> = { owner: 'Owner', manager: 'Manager' };

function ownerToken(): string | null {
  return typeof window === 'undefined' ? null : localStorage.getItem('owner_token');
}

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export default function OwnerTeamPage() {
  const router = useRouter();
  const [data, setData] = useState<OwnerTeamResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteLevel, setInviteLevel] = useState<OwnerLevel>('manager');
  const [inviting, setInviting] = useState(false);

  const load = useCallback(async () => {
    const token = ownerToken();
    if (!token) {
      router.push('/owners/login');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setData(await apiClient.ownerTeam(token));
    } catch (e) {
      setError(messageOf(e, 'Could not load your team.'));
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  const isOwner = data?.you.level === 'owner';

  function replaceMember(next: OwnerTeamMember) {
    setData((d) => (d ? { ...d, members: d.members.map((m) => (m.id === next.id ? { ...m, ...next, isYou: m.isYou } : m)) } : d));
  }

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    const token = ownerToken();
    if (!token || !inviteEmail.trim()) return;
    setInviting(true);
    setError(null);
    setNotice(null);
    try {
      const result = await apiClient.ownerTeamInvite(token, { email: inviteEmail.trim(), level: inviteLevel });
      setData((d) => (d ? { ...d, members: [...d.members.filter((m) => m.id !== result.member.id), result.member] } : d));
      setNotice(
        result.emailSent
          ? `Invitation sent to ${result.member.email}. The link works for 7 days.`
          : `${result.member.email} was added, but the email didn't send. Press Resend, or ask them to use "Forgot password" on the sign-in page.`
      );
      setInviteEmail('');
    } catch (err) {
      setError(messageOf(err, 'Could not send the invitation.'));
    } finally {
      setInviting(false);
    }
  }

  async function handleResend(member: OwnerTeamMember) {
    const token = ownerToken();
    if (!token) return;
    setBusyId(member.id);
    setError(null);
    setNotice(null);
    try {
      const result = await apiClient.ownerTeamResend(token, member.id);
      setNotice(
        result.emailSent
          ? `Invitation sent again to ${member.email}.`
          : `The email to ${member.email} didn't send. Try again in a minute.`
      );
    } catch (err) {
      setError(messageOf(err, 'Could not resend the invitation.'));
    } finally {
      setBusyId(null);
    }
  }

  async function handleLevel(member: OwnerTeamMember, level: OwnerLevel) {
    const token = ownerToken();
    if (!token || level === member.level) return;
    setBusyId(member.id);
    setError(null);
    setNotice(null);
    try {
      const result = await apiClient.ownerTeamChangeLevel(token, member.id, level);
      replaceMember(result.member);
      if (member.isYou) await load();
    } catch (err) {
      // The dropdown snaps back: the stored level did not change.
      setError(messageOf(err, 'Could not change that.'));
    } finally {
      setBusyId(null);
    }
  }

  async function handleRemove(member: OwnerTeamMember) {
    const token = ownerToken();
    if (!token) return;
    setBusyId(member.id);
    setError(null);
    setNotice(null);
    try {
      await apiClient.ownerTeamRemove(token, member.id);
      setConfirmingId(null);
      if (member.isYou) {
        localStorage.removeItem('owner_token');
        router.push('/owners/login');
        return;
      }
      setData((d) => (d ? { ...d, members: d.members.filter((m) => m.id !== member.id) } : d));
      setNotice(`${member.email} was removed.`);
    } catch (err) {
      setError(messageOf(err, 'Could not remove that person.'));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="min-h-screen bg-background" data-testid="page-owner-team">
      <header className="border-b">
        <div className="max-w-3xl mx-auto px-4 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold">Team</h1>
            <p className="text-sm text-muted-foreground">Who can run this account.</p>
          </div>
          <a href="/owners/dashboard" className="text-sm text-primary hover:underline" data-testid="link-dashboard">
            Back to dashboard
          </a>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-6 space-y-6">
        {error && (
          <p role="alert" data-testid="error-team" className="text-sm text-red-600 border border-red-200 bg-red-50 rounded px-3 py-2">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" data-testid="notice-team" className="text-sm text-green-800 border border-green-200 bg-green-50 rounded px-3 py-2">
            {notice}
          </p>
        )}

        <Card data-testid="card-team-members">
          <CardHeader>
            <CardTitle>People</CardTitle>
            <CardDescription>
              Owners can do everything: schedule games, set prices, connect payouts and add or remove people. Managers can
              schedule games, set stream links and run the scoreboard. The account always keeps at least one owner.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {loading && (
              <p data-testid="loading-team" className="text-sm text-muted-foreground">
                Loading…
              </p>
            )}

            {data && (
              <ul className="divide-y" data-testid="list-team-members">
                {data.members.map((m) => (
                  <li key={m.id} className="py-3 flex flex-wrap items-center gap-3" data-testid={`row-member-${m.id}`}>
                    <div className="min-w-0 flex-1">
                      <span className="text-sm font-medium break-all">{m.email}</span>
                      {m.isYou && (
                        <span className="ml-2 text-xs rounded bg-secondary px-1.5 py-0.5" data-testid={`badge-you-${m.id}`}>
                          You
                        </span>
                      )}
                      {m.status === 'invited' && (
                        <span className="ml-2 text-xs rounded bg-amber-100 text-amber-900 px-1.5 py-0.5" data-testid={`badge-invited-${m.id}`}>
                          Invited, no password yet
                        </span>
                      )}
                    </div>

                    {isOwner ? (
                      <>
                        <select
                          aria-label={`Level for ${m.email}`}
                          data-testid={`dropdown-level-${m.id}`}
                          className="border rounded px-2 py-1.5 text-sm bg-background"
                          value={m.level}
                          disabled={busyId === m.id}
                          onChange={(e) => void handleLevel(m, e.target.value as OwnerLevel)}
                        >
                          <option value="owner">Owner</option>
                          <option value="manager">Manager</option>
                        </select>

                        {m.status === 'invited' && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            data-testid={`btn-resend-${m.id}`}
                            disabled={busyId === m.id}
                            onClick={() => void handleResend(m)}
                          >
                            Resend invite
                          </Button>
                        )}

                        {confirmingId === m.id ? (
                          <span className="flex items-center gap-2 text-sm">
                            <span>{m.isYou ? 'Remove yourself?' : 'Remove?'}</span>
                            <Button
                              type="button"
                              variant="destructive"
                              size="sm"
                              data-testid={`btn-confirm-remove-${m.id}`}
                              disabled={busyId === m.id}
                              onClick={() => void handleRemove(m)}
                            >
                              Yes, remove
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              data-testid={`btn-cancel-remove-${m.id}`}
                              onClick={() => setConfirmingId(null)}
                            >
                              Cancel
                            </Button>
                          </span>
                        ) : (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            data-testid={`btn-remove-${m.id}`}
                            disabled={busyId === m.id}
                            onClick={() => setConfirmingId(m.id)}
                          >
                            Remove
                          </Button>
                        )}
                      </>
                    ) : (
                      <span className="text-sm text-muted-foreground" data-testid={`label-level-${m.id}`}>
                        {LEVEL_LABEL[m.level]}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}

            {data && !isOwner && (
              <p className="text-xs text-muted-foreground" data-testid="note-managers-readonly">
                Only an owner can add people or change who can do what.
              </p>
            )}
          </CardContent>
        </Card>

        {isOwner && (
          <Card data-testid="card-team-invite">
            <CardHeader>
              <CardTitle>Add someone</CardTitle>
              <CardDescription>
                They get an email with a link to set a password. It works for 7 days. Use the email they will sign in with.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form className="grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end" data-testid="form-invite" onSubmit={(e) => void handleInvite(e)}>
                <div className="space-y-1">
                  <Label htmlFor="invite-email">Email</Label>
                  <Input
                    id="invite-email"
                    type="email"
                    autoComplete="off"
                    data-testid="input-invite-email"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="coach@example.com"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="invite-level">Can</Label>
                  <select
                    id="invite-level"
                    data-testid="dropdown-invite-level"
                    className="w-full border rounded px-2 py-2 text-sm bg-background"
                    value={inviteLevel}
                    onChange={(e) => setInviteLevel(e.target.value as OwnerLevel)}
                  >
                    <option value="manager">Manager: games, streams, scoreboard</option>
                    <option value="owner">Owner: everything</option>
                  </select>
                </div>
                <Button type="submit" data-testid="btn-send-invite" data-loading={inviting} disabled={inviting || !inviteEmail.trim()}>
                  {inviting ? 'Sending…' : 'Send invite'}
                </Button>
              </form>
            </CardContent>
          </Card>
        )}
      </main>
    </div>
  );
}
