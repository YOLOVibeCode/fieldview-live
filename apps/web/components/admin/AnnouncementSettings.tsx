'use client';

/**
 * Super admin: post an announcement that every team and game page shows (a banner above
 * the video and a row in every chat), see what is showing, and end one early.
 */

import { useCallback, useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { AdminAnnouncement, AdminAnnouncementList } from '@/lib/api-client';

export interface AnnouncementApi {
  list(): Promise<AdminAnnouncementList>;
  create(input: { message: string; hours: number | null }): Promise<AdminAnnouncement>;
  end(id: string): Promise<AdminAnnouncement>;
}

/** How long an announcement shows. '' = until it is ended. */
const DURATIONS: Array<{ value: string; label: string }> = [
  { value: '1', label: '1 hour' },
  { value: '4', label: '4 hours' },
  { value: '24', label: '1 day' },
  { value: '72', label: '3 days' },
  { value: '168', label: '1 week' },
  { value: '', label: 'Until I end it' },
];

const STATUS_LABEL: Record<AdminAnnouncement['status'], string> = {
  active: 'Showing now',
  expired: 'Ran out',
  ended: 'Ended',
};

const errorText = (err: unknown, fallback: string) => (err instanceof Error && err.message ? err.message : fallback);

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export function AnnouncementSettings({ api }: { api: AnnouncementApi }) {
  const [items, setItems] = useState<AdminAnnouncement[] | null>(null);
  const [maxLength, setMaxLength] = useState(500);
  const [message, setMessage] = useState('');
  const [duration, setDuration] = useState('24');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [posted, setPosted] = useState<string | null>(null);

  const load = useCallback(() => {
    return api
      .list()
      .then((data) => {
        setItems(data.announcements);
        setMaxLength(data.maxLength);
      })
      .catch((err: unknown) => setError(errorText(err, 'Could not load announcements.')));
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  const text = message.trim();

  async function post(e: React.FormEvent) {
    e.preventDefault();
    if (!text || busy) return;
    setBusy(true);
    setError(null);
    setPosted(null);
    try {
      await api.create({ message: text, hours: duration ? Number(duration) : null });
      setMessage('');
      setPosted('Posted. Pages that are open show it within about a minute.');
      await load();
    } catch (err) {
      setError(errorText(err, 'Could not post the announcement.'));
    } finally {
      setBusy(false);
    }
  }

  async function end(id: string) {
    setError(null);
    setPosted(null);
    try {
      await api.end(id);
      await load();
    } catch (err) {
      setError(errorText(err, 'Could not end the announcement.'));
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Post an announcement</CardTitle>
          <CardDescription>
            Everyone watching sees it on every team and game page: a banner above the video and a line in the
            chat, marked FieldView. Viewers do not need to be signed in.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={post} className="space-y-4" data-testid="form-announcement">
            <div className="space-y-1">
              <label htmlFor="announcement-message" className="text-sm font-medium">
                Message
              </label>
              <textarea
                id="announcement-message"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                maxLength={maxLength}
                rows={3}
                placeholder="What is happening in the app?"
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                data-testid="input-announcement-message"
              />
              <p className="text-xs text-muted-foreground" data-testid="announcement-length">
                {message.length} of {maxLength} characters
              </p>
            </div>

            <div className="space-y-1">
              <label htmlFor="announcement-duration" className="text-sm font-medium">
                Show it for
              </label>
              <select
                id="announcement-duration"
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                className="block w-full sm:w-56 rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                data-testid="select-announcement-duration"
              >
                {DURATIONS.map((d) => (
                  <option key={d.label} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>

            {error && (
              <p role="alert" className="text-sm text-destructive" data-testid="error-announcement">
                {error}
              </p>
            )}
            {posted && (
              <p role="status" className="text-sm text-muted-foreground" data-testid="announcement-posted">
                {posted}
              </p>
            )}

            <Button type="submit" disabled={!text || busy} data-testid="btn-post-announcement">
              {busy ? 'Posting…' : 'Post to everyone'}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Recent announcements</CardTitle>
          <CardDescription>Up to five show at once, newest first.</CardDescription>
        </CardHeader>
        <CardContent>
          {items === null && !error && <p className="text-sm text-muted-foreground">Loading…</p>}
          {items !== null && items.length === 0 && (
            <p className="text-sm text-muted-foreground" data-testid="announcement-empty">
              Nothing posted yet.
            </p>
          )}
          {items !== null && items.length > 0 && (
            <ul className="divide-y" data-testid="announcement-list">
              {items.map((a) => (
                <li key={a.id} className="py-3 flex items-start gap-3" data-testid={`announcement-${a.id}`}>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm break-words">{a.message}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      <span data-testid={`announcement-status-${a.id}`}>{STATUS_LABEL[a.status]}</span>
                      {' · posted '}
                      {when(a.createdAt)}
                      {a.status === 'active' && (a.expiresAt ? ` · shows until ${when(a.expiresAt)}` : ' · shows until ended')}
                    </p>
                  </div>
                  {a.status === 'active' && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void end(a.id)}
                      className="shrink-0"
                      data-testid={`btn-end-announcement-${a.id}`}
                    >
                      End now
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
