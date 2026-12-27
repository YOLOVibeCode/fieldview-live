/**
 * Texts that name their pages: how the rules read the names, and how the names
 * are matched to the games on now.
 */
import { describe, expect, it } from 'vitest';

import type { AttachTargets, CoachGame, CoachTeamPage } from '../interfaces';
import { readRules } from '../interpret/RulesInterpreter';
import { matchesGroup, selectTargets } from '../resolve/TargetSelector';

const targetsOf = (body: string): AttachTargets | undefined => {
  const intent = readRules(body);
  return intent?.action === 'attach' ? intent.targets : undefined;
};

describe('reading the pages a text names', () => {
  it.each<[string, AttachTargets | undefined]>([
    ['add the stream to the game', undefined],
    ['ATTACH', undefined],
    ["update the current active game with the current Veo session that's streaming", undefined],
    ['set the live stream to both of the current Riverside games', { many: true, groups: [['riverside']], team: false }],
    ['put the live stream on the JV and JV2 games', { many: false, groups: [['jv'], ['jv2']], team: false }],
    ['put the vao on JV, JV2 & varsity', { many: false, groups: [['jv'], ['jv2'], ['varsity']], team: false }],
    ['put the stream on the Riverside JV game', { many: false, groups: [['riverside', 'jv']], team: false }],
    ['change the team page video to the live stream', { many: false, groups: [], team: true }],
    ['put the stream on all games and the team page too', { many: true, groups: [], team: true }],
  ])('%s', (body, expected) => {
    expect(targetsOf(body)).toEqual(expected);
  });

  it('keeps names short and few', () => {
    const long = `put the stream on ${'x'.repeat(80)} and a and b and c and d and e and f`;
    const targets = targetsOf(long);
    expect(targets?.groups.length).toBeLessThanOrEqual(5);
    expect(targets?.groups[0][0].length).toBe(40);
  });
});

const game = (eventId: string, title: string, directStreamId = 'team-1'): CoachGame => ({
  eventId,
  directStreamId,
  title,
  parentSlug: 'diablos',
  eventSlug: title.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
  scheduledStartAt: new Date('2026-12-21T21:00:00.000Z'),
  streamUrl: null,
});
const VARSITY = game('g-v', 'Varsity vs North Riverside');
const JV = game('g-jv', 'JV vs North Riverside');
const JV2 = game('g-jv2', 'JV2 vs North Riverside');
const OTHER = game('g-o', 'U12 vs Central', 'team-2');
const GAMES = [VARSITY, JV, JV2, OTHER];
const TEAM_1: CoachTeamPage = { directStreamId: 'team-1', title: 'Diablos', slug: 'diablos', streamUrl: null };
const TEAM_2: CoachTeamPage = { directStreamId: 'team-2', title: 'Diablos U12', slug: 'diablos-u12', streamUrl: null };
const t = (partial: Partial<AttachTargets>): AttachTargets => ({ many: false, groups: [], team: false, ...partial });

describe('matching names to games', () => {
  it('needs every word of a group, as whole words', () => {
    expect(matchesGroup(JV, ['jv'])).toBe(true);
    expect(matchesGroup(JV2, ['jv'])).toBe(false);
    expect(matchesGroup(JV, ['riverside', 'jv'])).toBe(true);
    expect(matchesGroup(VARSITY, ['riverside', 'jv'])).toBe(false);
  });

  it('accepts words run together: "jv 2" is JV2', () => {
    expect(matchesGroup(JV2, ['jv', '2'])).toBe(true);
  });

  it('one group matching one game: that game', () => {
    expect(selectTargets({ targets: t({ groups: [['jv2']] }), games: GAMES, teams: [] })).toEqual({
      kind: 'pages',
      games: [JV2],
      teams: [],
    });
  });

  it('several groups: every game they match', () => {
    expect(selectTargets({ targets: t({ groups: [['jv'], ['jv2']] }), games: GAMES, teams: [] })).toEqual({
      kind: 'pages',
      games: [JV, JV2],
      teams: [],
    });
  });

  it('one group matching several games without "both"/"all": ask among them', () => {
    expect(selectTargets({ targets: t({ groups: [['riverside']] }), games: GAMES, teams: [] })).toEqual({
      kind: 'ask',
      games: [VARSITY, JV, JV2],
    });
  });

  it('"both"/"all" with a name: every game the name matches', () => {
    expect(selectTargets({ targets: t({ many: true, groups: [['riverside']] }), games: GAMES, teams: [] })).toEqual({
      kind: 'pages',
      games: [VARSITY, JV, JV2],
      teams: [],
    });
  });

  it('"all" with no name: every game on now', () => {
    expect(selectTargets({ targets: t({ many: true }), games: [JV, JV2], teams: [] })).toEqual({
      kind: 'pages',
      games: [JV, JV2],
      teams: [],
    });
  });

  it('a group no game matches: the names are not trusted', () => {
    expect(selectTargets({ targets: t({ groups: [['jv'], ['eagles']] }), games: GAMES, teams: [] })).toEqual({
      kind: 'unresolved',
    });
  });

  it('the team page of the games named', () => {
    expect(selectTargets({ targets: t({ groups: [['u12']], team: true }), games: GAMES, teams: [TEAM_1, TEAM_2] })).toEqual({
      kind: 'pages',
      games: [OTHER],
      teams: [TEAM_2],
    });
  });

  it('the team page alone: the team of the games on now', () => {
    expect(selectTargets({ targets: t({ team: true }), games: [JV], teams: [TEAM_1, TEAM_2] })).toEqual({
      kind: 'pages',
      games: [],
      teams: [TEAM_1],
    });
  });

  it('the team page with no game on now: the account\'s only team page, or not settled', () => {
    expect(selectTargets({ targets: t({ team: true }), games: [], teams: [TEAM_1] })).toEqual({
      kind: 'pages',
      games: [],
      teams: [TEAM_1],
    });
    expect(selectTargets({ targets: t({ team: true }), games: [], teams: [TEAM_1, TEAM_2] })).toEqual({ kind: 'unresolved' });
  });

  it('more than five pages: not settled by text', () => {
    const many = Array.from({ length: 6 }, (_, i) => game(`g${i}`, `Game ${i} vs Riverside`));
    expect(selectTargets({ targets: t({ many: true }), games: many, teams: [] }).kind).toBe('ask');
  });
});
