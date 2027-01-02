import { createRequire } from 'node:module';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const config = require(path.resolve(__dirname, '../../next.config.js')) as {
  redirects: () => Promise<{ source: string; destination: string; permanent: boolean }[]>;
};

describe('old demo addresses', () => {
  it('go to the Coaches page', async () => {
    const redirects = await config.redirects();
    for (const source of ['/demo-complete', '/demo/v2']) {
      expect(redirects.find((redirect) => redirect.source === source)).toMatchObject({ destination: '/coaches' });
    }
  });
});
