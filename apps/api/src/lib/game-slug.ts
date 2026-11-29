/**
 * Builds a game address from opponent + kickoff in the coach's time zone.
 * Clash: append -2, then -3.
 */

const DEFAULT_TIME_ZONE = 'America/Chicago';

export function slugifyOpponent(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return slug || 'opponent';
}

export function dateStampInZone(startsAt: Date, timeZone = DEFAULT_TIME_ZONE): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(startsAt);
  const year = parts.find((p) => p.type === 'year')?.value ?? '0000';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}${month}${day}`;
}

export function buildGameSlug(
  startsAt: Date,
  opponent: string,
  existingSlugs: readonly string[],
  timeZone = DEFAULT_TIME_ZONE
): string {
  const taken = new Set(existingSlugs);
  const base = `${dateStampInZone(startsAt, timeZone)}-${slugifyOpponent(opponent)}`;
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) {
    n += 1;
  }
  return `${base}-${n}`;
}

export function gameTitle(teamName: string, opponent: string, home: boolean): string {
  return home ? `${teamName} vs ${opponent}` : `${opponent} vs ${teamName}`;
}

export function gameScoreboardNames(
  teamName: string,
  opponent: string,
  home: boolean
): { scoreboardHomeTeam: string; scoreboardAwayTeam: string } {
  return home
    ? { scoreboardHomeTeam: teamName, scoreboardAwayTeam: opponent }
    : { scoreboardHomeTeam: opponent, scoreboardAwayTeam: teamName };
}
