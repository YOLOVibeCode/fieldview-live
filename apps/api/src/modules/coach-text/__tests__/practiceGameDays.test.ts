/**
 * The public Coaches demos show texts and replies from @fieldview/data-model.
 * This sends each of those texts through the real engine, in order and at the
 * time the demo says, and checks the reply word for word and which pages show
 * the broadcast after it. It also runs the demos' "fills in by itself" moments
 * through the real unattended matcher.
 *
 * A failure here means the demo no longer matches the product: fix the words in
 * packages/data-model/src/walkthroughs, not this test.
 */
import { PRACTICE_GAME_DAYS, type PracticeBroadcast, type PracticeGameDay } from '@fieldview/data-model';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { LiveStream, MatchCandidate } from '../../camera-sources/interfaces';
import { attachWindow } from '../../camera-sources/matching/attachWindows';
import { GameOnNowMatcher } from '../../camera-sources/matching/GameOnNowMatcher';
import { AccountChooser } from '../AccountChooser';
import { CoachTextEngine } from '../CoachTextEngine';

import {
  FakeCommandLog,
  FakeConsent,
  FakeConversationStore,
  FakeLinkStore,
  FakeSettingsStore,
  commandFakes,
  makeOwner,
} from './fakes';

const PHONE = '+12145550100';
const LINK_ID = '11111111-1111-4111-8111-111111111111';
const STREAM_URL = 'https://stream.example.com/practice.m3u8';

/** Questions only keep ids in the real format, so the made-up games get some. */
const eventIdOf = (index: number): string => `aaaaaaaa-aaaa-4aaa-8aaa-${String(index + 1).padStart(12, '0')}`;

const toStream = (broadcast: PracticeBroadcast): LiveStream => ({
  provider: 'veo',
  title: broadcast.title,
  streamUrl: STREAM_URL,
  startedAt: new Date(broadcast.startedAt),
});

/** The words inside the reply, unescaped. */
function wordsOf(result: { handled: boolean; twiml?: string }): string {
  return (result.twiml ?? '')
    .replace(/^<Response><Message>/, '')
    .replace(/<\/Message><\/Response>$/, '')
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&');
}

/** Sends every text of a practice game day through the real engine. */
async function play(day: PracticeGameDay): Promise<{ text: string; reply: string; showing: string[] }[]> {
  let now = new Date(day.texts[0].at);
  const clock = (): Date => now;
  const links = new FakeLinkStore();
  links.addOwner(makeOwner({ ownerUserId: 'user-1', ownerAccountId: 'account-1', accountName: 'Tigers' }));
  links.seed({ id: LINK_ID, ownerUserId: 'user-1', phoneE164: PHONE, label: 'Jordan', verifiedAt: now, lastCommandAt: now });
  const conversations = new FakeConversationStore();
  const { pages, lookup, keywords } = commandFakes(conversations, clock);
  day.games.forEach((game, index) => {
    pages.add('account-1', {
      eventId: eventIdOf(index),
      eventSlug: game.slug,
      parentSlug: day.teamSlug,
      title: game.title,
      scheduledStartAt: new Date(game.startsAt),
      streamUrl: day.showingAtStart.includes(game.slug) ? STREAM_URL : null,
    });
  });
  lookup.byAccount.set('account-1', {
    streams: [toStream(day.broadcast)],
    sources: [{ provider: 'veo', displayName: 'Veo', status: 'ok' }],
  });
  let questions = 0;
  const engine = new CoachTextEngine({
    linking: { completeFromText: vi.fn(), pause: vi.fn(), resume: vi.fn(), removePhone: vi.fn() },
    links,
    commands: new FakeCommandLog(clock),
    chooser: new AccountChooser({ links, conversations, now: clock }),
    conversations,
    settings: new FakeSettingsStore(),
    consent: new FakeConsent(clock),
    keywords,
    games: pages,
    lookup,
    writer: pages,
    now: clock,
    newId: () => `00000000-0000-4000-8000-${String((questions += 1)).padStart(12, '0')}`,
  });

  const heard: { text: string; reply: string; showing: string[] }[] = [];
  for (const [index, turn] of day.texts.entries()) {
    now = new Date(turn.at);
    const result = await engine.handleInbound({
      from: PHONE,
      body: turn.text,
      messageSid: `SM${String(index + 1).padStart(32, '0')}`,
      twilioVerified: true,
      receivedAtMs: now.getTime(),
    });
    heard.push({
      text: turn.text,
      reply: wordsOf(result),
      showing: day.games
        .filter((_game, at) => pages.pages.get(eventIdOf(at))?.game.streamUrl === STREAM_URL)
        .map((game) => game.slug),
    });
  }
  return heard;
}

describe.each(Object.entries(PRACTICE_GAME_DAYS))('the %s demo', (_name, day) => {
  beforeEach(() => {
    vi.stubEnv('COACH_TEXT_ENABLED', 'true');
    vi.stubEnv('COACH_TEXT_OWNER_ALLOWLIST', '');
    vi.stubEnv('COACH_TEXT_DEFAULT_TIME_ZONE', day.timeZone);
    vi.stubEnv('COACH_TEXT_REPLY_BUDGET_MS', '');
    vi.stubEnv('COACH_TEXT_QUESTION_TTL_SECONDS', '');
    vi.stubEnv('RELAY_INBOUND_SECRET', 'test-relay-secret');
    vi.stubEnv('APP_URL', '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('shows the replies and the pages the real engine gives', async () => {
    expect(await play(day)).toEqual(
      day.texts.map(({ text, reply, showing }) => ({ text, reply, showing: [...showing] }))
    );
  });

  it.each(day.autoFills.map((fill) => [fill.at, fill] as const))(
    'fills in by itself, or does not, as the real matcher decides at %s',
    async (_at, fill) => {
      const now = new Date(fill.at);
      const window = attachWindow(now);
      const candidates: MatchCandidate[] = day.games
        .filter((game) => {
          const startsAt = new Date(game.startsAt);
          return startsAt >= window.gte && startsAt <= window.lte;
        })
        .map((game) => ({
          eventId: game.slug,
          eventSlug: game.slug,
          title: game.title,
          directStreamSlug: day.teamSlug,
          currentStreamUrl: null,
        }));
      const matches = await new GameOnNowMatcher(() => now).match([toStream(fill.broadcast)], candidates);
      expect(matches.map((match) => match.event.eventSlug)).toEqual(fill.fills ? [fill.fills] : []);
    }
  );
});
