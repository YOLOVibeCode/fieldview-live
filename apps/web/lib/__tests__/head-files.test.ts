import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * Files every page's <head> points at must exist. A manifest declared without a
 * file made every page load request a 404 (fieldview.live/manifest.json, found
 * 2026-12-18), and with no icon at all Google showed a blank globe next to the
 * site in search results.
 */
const WEB_DIR = path.resolve(__dirname, '../..');
const layout = readFileSync(path.join(WEB_DIR, 'app/layout.tsx'), 'utf8');

function anyExists(rels: string[]): boolean {
  return rels.some((rel) => existsSync(path.join(WEB_DIR, rel)));
}

describe('head files', () => {
  it('declares a web manifest only if one is served', () => {
    const declared = layout.match(/manifest:\s*'([^']+)'/)?.[1];
    if (declared === undefined) return;
    const name = declared.replace(/^\//, '');
    expect(anyExists([`public/${name}`, 'app/manifest.ts', 'app/manifest.json', 'app/manifest.webmanifest'])).toBe(true);
  });

  it('has a site icon for browser tabs and search results', () => {
    expect(anyExists(['app/icon.svg', 'app/icon.png', 'app/icon.tsx', 'app/favicon.ico', 'public/favicon.ico'])).toBe(true);
  });

  it('keeps the icon a square SVG that Google accepts (multiple of 48px)', () => {
    const svg = readFileSync(path.join(WEB_DIR, 'app/icon.svg'), 'utf8');
    expect(svg).toContain('viewBox="0 0 48 48"');
  });
});
