import { describe, expect, it } from 'vitest';

import { metadata as gameMeta } from '../(public)/game/[gameId]/layout';
import { metadata as orgTeamMeta } from '../[org]/[team]/layout';
import { metadata as directMeta } from '../direct/layout';
import { metadata as liteMeta } from '../lite/layout';
import { metadata as playMeta } from '../play/layout';
import { metadata as streamMeta } from '../stream/layout';
import { metadata as watchMeta } from '../watch/layout';

describe('team watch page layouts', () => {
  it.each([
    ['/direct', directMeta],
    ['/lite', liteMeta],
    ['/watch', watchMeta],
    ['/stream', streamMeta],
    ['/play', playMeta],
    ['/game', gameMeta],
    ['/<org>/<team>', orgTeamMeta],
  ])('%s carries robots noindex, nofollow', (_route, meta) => {
    expect(meta.robots).toEqual({ index: false, follow: false });
  });
});
