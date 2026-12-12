function tokenFromHash(hash: string): string | null {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  const token = new URLSearchParams(raw).get('token');
  return token && token.length > 0 ? token : null;
}

let captured: string | null | undefined;
const started = new Set<string>();

/** Reads `#token=` once, then strips the hash so it cannot leak via Referer. */
export function takeMagicLinkToken(): string | null {
  if (typeof window === 'undefined') return null;
  if (captured === undefined) {
    captured = tokenFromHash(window.location.hash);
    if (window.location.hash) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    }
  }
  return captured;
}

export function markMagicLinkStarted(token: string): boolean {
  if (started.has(token)) return false;
  started.add(token);
  return true;
}

export function releaseMagicLinkToken(token: string): void {
  started.delete(token);
}

export function resetMagicLinkTokenState(): void {
  captured = undefined;
  started.clear();
}
