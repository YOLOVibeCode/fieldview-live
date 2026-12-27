/**
 * Coach text commands: which pages an attach text names.
 *
 * Pure. Matches the names a text gave against the games on now:
 *
 * - A game matches a name group when every word of the group is a word of its
 *   title or slug ("jv" matches "JV vs Riverside", not "JV2 vs Riverside"), or
 *   the group's words run together are one ("jv 2" matches "JV2").
 * - Every group must match at least one game. If any group matches none, the
 *   names are not trusted and the caller asks, as it would with no names.
 * - One game matched and no "both"/"all": that game.
 * - Several matched, and the text said "both"/"all" or gave several groups: all
 *   of them. Several matched from one group without "both"/"all": ask among them.
 * - No names, "both"/"all": every game on now.
 *
 * The team page is the parent of the chosen games, or, when no game is chosen,
 * the parents of the games on now, or the account's only team page.
 */
import type { AttachTargets, CoachGame, CoachTeamPage } from '../interfaces';

import { MAX_OPTIONS } from './GameResolver';

export type TargetSelection =
  /** Act on these pages. */
  | { kind: 'pages'; games: CoachGame[]; teams: CoachTeamPage[] }
  /** The names matched several games but did not say "both" or "all": ask among these. */
  | { kind: 'ask'; games: CoachGame[] }
  /** The names did not settle it: carry on as if the text named no pages. */
  | { kind: 'unresolved' };

function wordsOf(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/'/g, '')
      .split(/[^a-z0-9]+/)
      .filter((word) => word.length > 0)
  );
}

export function matchesGroup(game: Pick<CoachGame, 'title' | 'eventSlug'>, group: string[]): boolean {
  const words = new Set([...wordsOf(game.title), ...wordsOf(game.eventSlug)]);
  return group.every((word) => words.has(word)) || words.has(group.join(''));
}

/** The team pages of these games, in the order the games came. */
function teamsFor(games: CoachGame[], allTeams: CoachTeamPage[]): CoachTeamPage[] {
  const ids = [...new Set(games.map((game) => game.directStreamId))];
  return ids.map((id) => allTeams.find((team) => team.directStreamId === id)).filter((t): t is CoachTeamPage => !!t);
}

export function selectTargets(input: {
  targets: AttachTargets;
  games: CoachGame[];
  teams: CoachTeamPage[];
}): TargetSelection {
  const { targets, games, teams } = input;
  let chosen: CoachGame[] = [];

  if (targets.groups.length > 0) {
    const perGroup = targets.groups.map((group) => games.filter((game) => matchesGroup(game, group)));
    if (perGroup.some((matched) => matched.length === 0)) {
      return { kind: 'unresolved' };
    }
    chosen = games.filter((game) => perGroup.some((matched) => matched.includes(game)));
    if (chosen.length > 1 && !targets.many && targets.groups.length === 1) {
      return { kind: 'ask', games: chosen.slice(0, MAX_OPTIONS) };
    }
  } else if (targets.many) {
    chosen = games;
  }

  if (chosen.length > MAX_OPTIONS) {
    return { kind: 'ask', games: chosen.slice(0, MAX_OPTIONS) };
  }

  let teamPages: CoachTeamPage[] = [];
  if (targets.team) {
    const basis = chosen.length > 0 ? chosen : games;
    teamPages = teamsFor(basis, teams);
    if (teamPages.length === 0 && teams.length === 1) {
      teamPages = [...teams];
    }
    if (teamPages.length === 0) {
      return { kind: 'unresolved' };
    }
  }

  if (chosen.length === 0 && teamPages.length === 0) {
    return { kind: 'unresolved' };
  }
  if (chosen.length + teamPages.length > MAX_OPTIONS) {
    return { kind: 'unresolved' };
  }
  return { kind: 'pages', games: chosen, teams: teamPages };
}
