/**
 * Offline game page: show the signed-in coach what is live, one tap to attach it.
 */

'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';

import { ApiError, apiRequest } from '@/lib/api-client';

import { Button } from './ui/button';

interface FoundLiveStream {
  provider: string;
  providerName: string;
  title: string;
  streamUrl: string;
  startedAt?: string | null;
}

interface SourceReport {
  provider: string;
  displayName: string;
  status: 'ok' | 'needs_reconnect' | 'error';
}

interface LiveStreamSearchResponse {
  streams: FoundLiveStream[];
  sources: SourceReport[];
}

export interface CoachLiveStreamOfferProps {
  slug: string;
  adminToken: string;
  onAttached?: (streamUrl: string) => void;
}

function titleOf(stream: FoundLiveStream): string {
  return stream.title.trim() || 'Untitled stream';
}

function startedLabel(stream: FoundLiveStream): string {
  if (!stream.startedAt) return '';
  const started = new Date(stream.startedAt);
  if (Number.isNaN(started.getTime())) return '';
  return `started ${started.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
}

export function CoachLiveStreamOffer({ slug, adminToken, onAttached }: CoachLiveStreamOfferProps) {
  const [streams, setStreams] = useState<FoundLiveStream[] | null>(null);
  const [sources, setSources] = useState<SourceReport[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [savingUrl, setSavingUrl] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await apiRequest<LiveStreamSearchResponse>(
        `/api/direct/${encodeURIComponent(slug.toLowerCase())}/live-streams`,
        { headers: { Authorization: `Bearer ${adminToken}` } }
      );
      setStreams(data.streams);
      setSources(data.sources);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not look up live streams.');
    }
  }, [adminToken, slug]);

  useEffect(() => {
    void load();
  }, [load]);

  async function useStream(stream: FoundLiveStream) {
    setSavingUrl(stream.streamUrl);
    setError(null);
    try {
      await apiRequest(`/api/direct/${encodeURIComponent(slug.toLowerCase())}/settings`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ streamUrl: stream.streamUrl }),
      });
      onAttached?.(stream.streamUrl);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not attach this stream.');
    } finally {
      setSavingUrl(null);
    }
  }

  const reports = sources ?? [];
  const noProvider = streams !== null && reports.length === 0;

  return (
    <div className="mt-4 text-left space-y-2" data-testid="card-coach-live-stream">
      {error && (
        <p role="alert" data-testid="error-coach-live-stream" className="text-xs text-red-300">
          {error}
        </p>
      )}
      {streams === null && !error && (
        <p data-testid="loading-coach-live-stream" className="text-xs text-gray-400">
          Checking Veo…
        </p>
      )}
      {noProvider && (
        <p className="text-xs text-gray-300" data-testid="empty-coach-live-stream">
          No camera is connected.{' '}
          <Link href="/owners/camera-sources" className="underline" data-testid="link-connect-veo">
            Connect Veo
          </Link>
          {streams && streams.length > 0 ? ' Or grab the test stream below.' : ''}
        </p>
      )}
      {streams && streams.length === 0 && reports.length > 0 && (
        <p className="text-xs text-gray-400" data-testid="empty-coach-live-stream">
          Nothing is live on {reports.map((s) => s.displayName).join(', ')} right now.
        </p>
      )}
      {streams && streams.length > 0 && (
        <ul className="space-y-2" data-testid="list-coach-live-streams">
          {streams.map((stream) => (
            <li key={stream.streamUrl} className="space-y-1">
              <p className="text-sm text-white" data-testid={`text-live-stream-${stream.provider}`}>
                {stream.providerName} is live: {titleOf(stream)}
                {startedLabel(stream) ? `, ${startedLabel(stream)}` : ''}
              </p>
              <Button
                type="button"
                size="sm"
                data-testid={`btn-use-this-stream-${stream.streamUrl}`}
                data-loading={savingUrl === stream.streamUrl}
                disabled={savingUrl !== null}
                onClick={() => void useStream(stream)}
              >
                {savingUrl === stream.streamUrl ? 'Attaching…' : 'Use this stream'}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
