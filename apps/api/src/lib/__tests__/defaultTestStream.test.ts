import { describe, expect, it } from 'vitest';

import { DEFAULT_TEST_STREAM_URL, defaultTestLiveStream } from '../defaultTestStream';

describe('defaultTestLiveStream', () => {
  it('offers the Mux sample on non-production so a coach without a camera can still demo', () => {
    expect(defaultTestLiveStream('dev')).toEqual({
      provider: 'test',
      providerName: 'Test stream',
      title: 'Default test stream',
      streamUrl: DEFAULT_TEST_STREAM_URL,
      startedAt: null,
    });
    expect(defaultTestLiveStream('uat')?.streamUrl).toBe(DEFAULT_TEST_STREAM_URL);
  });

  it('does not offer a fake camera on production', () => {
    expect(defaultTestLiveStream('production')).toBeNull();
  });
});
