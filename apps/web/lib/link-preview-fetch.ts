/**
 * Fetches a page's bootstrap on the server, for its link preview. Never throws: a slow
 * or missing API gives the plain preview instead of a broken page.
 */

import { previewSourceFor, type PreviewSource } from './link-preview';

const PREVIEW_FETCH_TIMEOUT_MS = 2500;

function apiUrl(): string {
  return process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4301';
}

export async function fetchPreviewSource(slug: string): Promise<PreviewSource | null> {
  try {
    const res = await fetch(`${apiUrl()}/api/direct/${encodeURIComponent(slug)}/bootstrap`, {
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(PREVIEW_FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    return previewSourceFor(slug, (await res.json()) as PreviewSource);
  } catch {
    return null;
  }
}
