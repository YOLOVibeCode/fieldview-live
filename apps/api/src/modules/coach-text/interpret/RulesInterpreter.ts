/**
 * Coach text commands: reading a text with fixed rules.
 *
 * The text is trimmed, upper-cased, stripped of end punctuation, and curly
 * quotes become straight ones. Then the rules run in order, first match wins:
 *
 *   1. Exact words: MENU, LIVE, GAMES, ATTACH, UNDO, UNLINK, and a few phrases
 *      such as "what's live", "my games" and "put it back".
 *   2. Attach forms: a verb (attach, add, put, set, update, use, link, connect,
 *      switch, change) together with a stream word (stream, veo, vao, video,
 *      camera, feed, session, broadcast) anywhere in the text. "Vao" is how
 *      dictation writes Veo.
 *   3. A create form (a create verb directly followed by a page noun) in the same
 *      text as an attach form makes the attach also offer a new page.
 *   4. An attach form also reads which pages it names: "both", "all", "every" or
 *      "each"; "team page"; and the words left over once the command words are
 *      taken out, grouped on "and", "&", "+" or a comma ("the JV and JV2 games",
 *      "the Riverside JV game"). A word no page has is ignored later, never guessed.
 *
 * A create form on its own, and anything else, is not understood. Creating a
 * page by text comes in a later update.
 */

import type { AttachTargets, ICommandInterpreter, Intent } from '../interfaces';

const EXACT: Record<string, Intent> = {
  MENU: { action: 'menu' },
  LIVE: { action: 'live' },
  GAMES: { action: 'games' },
  ATTACH: { action: 'attach', offerNewPage: false },
  UNDO: { action: 'undo' },
  UNLINK: { action: 'unlink' },
  "WHAT'S LIVE": { action: 'live' },
  'WHATS LIVE': { action: 'live' },
  'WHAT IS LIVE': { action: 'live' },
  "WHAT'S STREAMING": { action: 'live' },
  'WHATS STREAMING': { action: 'live' },
  'WHAT IS STREAMING': { action: 'live' },
  'MY GAMES': { action: 'games' },
  'PUT IT BACK': { action: 'undo' },
};

const ATTACH_VERBS = new Set([
  'attach',
  'add',
  'put',
  'set',
  'update',
  'use',
  'link',
  'connect',
  'switch',
  'change',
]);

const STREAM_WORDS = new Set([
  'stream',
  'streams',
  'streaming',
  'veo',
  'vao',
  'video',
  'videos',
  'camera',
  'cameras',
  'feed',
  'feeds',
  'session',
  'sessions',
  'broadcast',
  'broadcasts',
]);

/** One-word create verbs. "set up" is matched as two words. */
const CREATE_VERBS = new Set(['add', 'create', 'make', 'start']);
const PAGE_NOUNS = new Set(['game', 'games', 'page', 'pages', 'event', 'events']);
/** Words allowed between a create verb and its noun: "create a page", "add a new game". */
const FILLERS = new Set(['a', 'an', 'the', 'new', 'another']);

/** Words that say "every page that matches". */
const MANY_WORDS = new Set(['both', 'all', 'every', 'each', 'everything']);
/** Words that split the names into groups. */
const GROUP_SPLITTERS = new Set(['and', 'plus']);
/** Words that are never part of a page name. */
const NOT_NAMES = new Set([
  ...ATTACH_VERBS,
  ...CREATE_VERBS,
  ...PAGE_NOUNS,
  ...FILLERS,
  ...MANY_WORDS,
  'veos', 'team', 'teams', 'match', 'matches', 'on', 'onto', 'to', 'into', 'in', 'at', 'for', 'of', 'from',
  'with', 'my', 'our', 'your', 'this', 'that', 'these', 'those', 'it', 'its', 'them', 'they', 'now', 'live',
  'current', 'currently', 'running', 'playing', 'today', 'tonight', 'please', 'pls', 'too', 'also', 'up',
  'over', 'latest', 'vs', 'v', 'versus', 'is', 'are', 'be', 'can', 'could', 'you', 'i', 'we', 'want', 'need',
  'go', 'going', 'one', 'ones', 'so', 'just', 'other', 'same', 'right', 'there', 'here', 'then', 'active',
  'thats', 'whats', 'which', 'whatever', 'what', 'started', 'starting', 'happening', 'game', 'cam', 'cams', 'link',
  'links', 'url', 'urls', 'hey', 'hi', 'thanks', 'thank', 'ok', 'okay', 'make', 'sure', 'get', 'let', 'lets',
]);

/** The text the rules read: one line, upper case, straight quotes, no end punctuation. */
export function normalizeText(body: string): string {
  return body
    .replace(/[‘’‚′`´]/g, "'")
    .replace(/[“”„″]/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase()
    .replace(/[\s.!?,;:]+$/, '')
    .trim();
}

function wordsOf(normalized: string): string[] {
  return normalized
    .toLowerCase()
    .replace(/'/g, '')
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 0);
}

function isStreamWord(word: string): boolean {
  // "livestream", "livestreams"
  return STREAM_WORDS.has(word) || word.endsWith('stream') || word.endsWith('streams');
}

function hasAttachForm(words: string[]): boolean {
  return words.some((word) => ATTACH_VERBS.has(word)) && words.some(isStreamWord);
}

/** A create verb directly followed by a page noun, allowing an article between. */
function hasCreateForm(words: string[]): boolean {
  for (let i = 0; i < words.length; i += 1) {
    let next = -1;
    if (CREATE_VERBS.has(words[i])) {
      next = i + 1;
    } else if (words[i] === 'set' && words[i + 1] === 'up') {
      next = i + 2;
    }
    if (next < 0) {
      continue;
    }
    while (next < words.length && FILLERS.has(words[next])) {
      next += 1;
    }
    if (next < words.length && PAGE_NOUNS.has(words[next])) {
      return true;
    }
  }
  return false;
}

/** Which pages an attach text names, or undefined when it names none. */
export function readTargets(normalized: string): AttachTargets | undefined {
  const words = normalized
    .toLowerCase()
    .replace(/'/g, '')
    .replace(/[,&+]/g, ' and ')
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 0);
  const many = words.some((word) => MANY_WORDS.has(word));
  const team = words.includes('team') || words.includes('teams');
  const groups: string[][] = [];
  let current: string[] = [];
  for (const word of words) {
    if (GROUP_SPLITTERS.has(word)) {
      if (current.length > 0) groups.push(current);
      current = [];
    } else if (!NOT_NAMES.has(word) && !isStreamWord(word)) {
      current.push(word);
    }
  }
  if (current.length > 0) groups.push(current);
  const kept = groups.slice(0, 5).map((group) => group.slice(0, 8).map((word) => word.slice(0, 40)));
  if (!many && !team && kept.length === 0) {
    return undefined;
  }
  return { many, groups: kept, team };
}

/** The rules on their own, for tests and for the engine. */
export function readRules(body: string): Intent | null {
  const normalized = normalizeText(body);
  if (!normalized) {
    return null;
  }
  const exact = EXACT[normalized];
  if (exact) {
    return { ...exact };
  }
  const words = wordsOf(normalized);
  if (hasAttachForm(words)) {
    const targets = readTargets(normalized);
    return targets
      ? { action: 'attach', offerNewPage: hasCreateForm(words), targets }
      : { action: 'attach', offerNewPage: hasCreateForm(words) };
  }
  return null;
}

export class RulesInterpreter implements ICommandInterpreter {
  interpret(body: string): Promise<Intent | null> {
    return Promise.resolve(readRules(body));
  }
}
