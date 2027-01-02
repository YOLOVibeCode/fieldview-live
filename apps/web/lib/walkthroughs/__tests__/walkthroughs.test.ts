import { existsSync } from 'node:fs';
import path from 'node:path';

import { ONE_GAME_NIGHT, PRACTICE_GAME_DAYS, THREE_TEAMS_ONE_CAMERA } from '@fieldview/data-model';
import { describe, expect, it } from 'vitest';

import { SITEMAP_PATHS } from '../../seo';
import { WALKTHROUGHS, findWalkthrough, frameAt, walkthroughPath } from '..';
import { practiceTime } from '../time';

const APP_DIR = path.resolve(__dirname, '../../../app');
const minutes = (clock: string): number => {
  const [, hour, minute] = /^(\d+):(\d+) PM$/.exec(clock) ?? [];
  return Number(hour) * 60 + Number(minute);
};

describe.each(WALKTHROUGHS.map((walkthrough) => [walkthrough.slug, walkthrough] as const))('%s', (slug, walkthrough) => {
  const day = PRACTICE_GAME_DAYS[slug];

  it('uses every practice text, in order, so nothing the engine test checks goes unseen', () => {
    const shown = walkthrough.steps.flatMap(({ action }) => (action.kind === 'text' ? [action.turn] : []));
    expect(shown).toEqual(day.texts);
  });

  it('shows the phone at the time the text is really sent', () => {
    for (const { clock, action } of walkthrough.steps) {
      if (action.kind === 'text') expect(clock).toBe(practiceTime(action.turn.at, day.timeZone));
      if (action.kind === 'broadcast') {
        const fill = day.autoFills.find(({ broadcast }) => broadcast.title === action.title);
        expect(fill, action.title).toBeDefined();
        expect(clock).toBe(practiceTime(fill!.broadcast.startedAt, day.timeZone));
        expect(action.fills).toEqual(fill!.fills ? [fill!.fills] : []);
      }
    }
  });

  it('never runs the clock backwards inside a scene', () => {
    walkthrough.steps.forEach((step, index) => {
      if (index > 0 && !step.scene) {
        expect(minutes(step.clock)).toBeGreaterThanOrEqual(minutes(walkthrough.steps[index - 1].clock));
      }
    });
  });

  it('names only pages that are in the game day', () => {
    const slugs = day.games.map((game) => game.slug);
    for (let done = 0; done <= walkthrough.steps.length; done += 1) {
      const frame = frameAt(walkthrough, done);
      for (const page of [...frame.showing, ...frame.sound]) expect(slugs).toContain(page);
    }
  });

  it('ends with every game on its page', () => {
    const end = frameAt(walkthrough, walkthrough.steps.length);
    expect(end.step).toBeNull();
    expect([...end.showing].sort()).toEqual(day.games.map((game) => game.slug).sort());
  });

  it('goes through one mistake: a page is empty or wrong on the way', () => {
    const counts = walkthrough.steps.map((_step, done) => frameAt(walkthrough, done).showing.length);
    expect(counts.some((count, index) => index > 0 && count < counts[index - 1])).toBe(true);
  });

  it('sends the coach to a screen that exists, and is in the sitemap', () => {
    expect(existsSync(path.join(APP_DIR, walkthrough.doIt.href, 'page.tsx'))).toBe(true);
    expect(SITEMAP_PATHS).toContain(walkthroughPath(walkthrough));
    expect(findWalkthrough(slug)).toBe(walkthrough);
  });
});

describe('the practice data', () => {
  it('has a demo for every game day', () => {
    expect(WALKTHROUGHS.map(({ slug }) => slug).sort()).toEqual(Object.keys(PRACTICE_GAME_DAYS).sort());
  });

  it('uses only the made-up teams this public repository allows', () => {
    for (const day of Object.values(PRACTICE_GAME_DAYS)) {
      expect(day.teamSlug).toBe('tigers');
      for (const game of day.games) expect(game.title).toMatch(/^(Varsity|JV|JV2) vs Riverside$/);
    }
  });
});

describe('frameAt', () => {
  const one = findWalkthrough('one-game-night')!;
  const three = findWalkthrough('three-teams-one-camera')!;

  it('fills the page by itself after a broadcast with the opponent in its title', () => {
    expect(frameAt(one, 0).showing).toEqual([]);
    expect(frameAt(one, 1).showing).toEqual(['varsity']);
  });

  it('starts a new scene with an empty page', () => {
    expect(frameAt(one, 2)).toMatchObject({ showing: [], messages: [], sound: [] });
    expect(frameAt(one, 3).showing).toEqual([]);
  });

  it('keeps the texts so far, newest last', () => {
    expect(frameAt(one, 5).messages).toEqual(
      ONE_GAME_NIGHT.texts.flatMap(({ text, reply }) => [
        { from: 'coach', text },
        { from: 'fieldview', text: reply },
      ])
    );
  });

  it('takes the stream off only the page the last text changed', () => {
    expect(frameAt(three, 0).showing).toEqual(THREE_TEAMS_ONE_CAMERA.showingAtStart);
    expect(frameAt(three, 4).showing).toEqual(['jv2', 'jv', 'varsity']);
    expect(frameAt(three, 5).showing).toEqual(['jv2', 'jv']);
  });

  it('puts sound on at the end of the one-game night', () => {
    expect(frameAt(one, 5).sound).toEqual([]);
    expect(frameAt(one, 6).sound).toEqual(['varsity']);
  });
});
