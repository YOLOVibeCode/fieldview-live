import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CoachLiveStreamOffer } from '../CoachLiveStreamOffer';

function respond(body: unknown): void {
  (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(body) });
}

describe('CoachLiveStreamOffer', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  it('saves the live stream on one tap', async () => {
    respond({
      streams: [
        {
          provider: 'veo',
          providerName: 'Veo',
          title: 'Sting vs FC Storm',
          streamUrl: 'https://stream.mux.com/LIVE.m3u8',
          startedAt: '2026-11-22T16:57:00.000Z',
        },
      ],
      sources: [{ provider: 'veo', displayName: 'Veo', status: 'ok' }],
    });
    respond({ success: true });
    const onAttached = vi.fn();

    render(
      <CoachLiveStreamOffer slug="stingquinn/20261122-fc-storm" adminToken="jwt" onAttached={onAttached} />
    );

    await waitFor(() => expect(screen.getByTestId('list-coach-live-streams')).toBeInTheDocument());
    expect(screen.getByText(/Veo is live: Sting vs FC Storm/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Use this stream' }));

    await waitFor(() => expect(onAttached).toHaveBeenCalledWith('https://stream.mux.com/LIVE.m3u8'));
    const calls = (fetch as ReturnType<typeof vi.fn>).mock.calls as [string, RequestInit][];
    expect(calls[1][0]).toMatch(/\/api\/direct\/stingquinn%2F20261122-fc-storm\/settings$/);
    expect(calls[1][1].method).toBe('POST');
    expect(JSON.parse(String(calls[1][1].body))).toEqual({ streamUrl: 'https://stream.mux.com/LIVE.m3u8' });
  });

  it('links to connect Veo when no camera is connected', async () => {
    respond({ streams: [], sources: [] });

    render(<CoachLiveStreamOffer slug="stingquinn/20261122-fc-storm" adminToken="jwt" />);

    await waitFor(() => expect(screen.getByTestId('link-connect-veo')).toHaveAttribute('href', '/owners/camera-sources'));
  });

  it('lets the coach grab the default test stream when no camera is live', async () => {
    respond({
      streams: [
        {
          provider: 'test',
          providerName: 'Test stream',
          title: 'Default test stream',
          streamUrl: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
          startedAt: null,
        },
      ],
      sources: [],
    });
    respond({ success: true });
    const onAttached = vi.fn();

    render(
      <CoachLiveStreamOffer slug="stingquinn/20261122-fc-storm" adminToken="jwt" onAttached={onAttached} />
    );

    await waitFor(() => expect(screen.getByTestId('list-coach-live-streams')).toBeInTheDocument());
    expect(screen.getByText(/Test stream is live: Default test stream/)).toBeInTheDocument();
    expect(screen.getByTestId('link-connect-veo')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Use this stream' }));

    await waitFor(() =>
      expect(onAttached).toHaveBeenCalledWith('https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8')
    );
  });
});
