/**
 * Unattended attach requires a shared team/opponent word so another camera on
 * the same Veo club account is not written onto this game.
 */

const STOP = new Set([
  'and',
  'club',
  'ecnl',
  'fc',
  'for',
  'game',
  'rl',
  'sc',
  'soccer',
  'the',
  'united',
  'vs',
]);

export function titleWords(title: string): Set<string> {
  return new Set(
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .split(/\s+/)
      .filter((word) => word.length >= 3 && !STOP.has(word))
  );
}

export function sharesTitleWord(gameTitle: string, streamTitle: string): boolean {
  const streamWords = titleWords(streamTitle);
  for (const word of titleWords(gameTitle)) {
    if (streamWords.has(word)) return true;
  }
  return false;
}
