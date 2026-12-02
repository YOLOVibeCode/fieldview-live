import { type ServerEnv, resolveServerEnv } from './env';

/** Public Mux sample HLS used by seed-dev and the demo player. */
export const DEFAULT_TEST_STREAM_URL = 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8';

export interface DefaultTestLiveStream {
  provider: 'test';
  providerName: 'Test stream';
  title: 'Default test stream';
  streamUrl: string;
  startedAt: null;
}

/** Mux sample for coaches without a camera. Never on production. */
export function defaultTestLiveStream(
  env: ServerEnv = resolveServerEnv()
): DefaultTestLiveStream | null {
  if (env === 'production') return null;
  return {
    provider: 'test',
    providerName: 'Test stream',
    title: 'Default test stream',
    streamUrl: process.env.DEFAULT_TEST_STREAM_URL || DEFAULT_TEST_STREAM_URL,
    startedAt: null,
  };
}
