import Link from 'next/link';

import { COACHES_PATH } from '../lib/seo';

/** Wordmark, coach practice runs and owner login for public marketing pages. */
export function PublicHeader() {
  return (
    <header
      className="sticky top-0 z-10 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60"
      data-testid="header-public"
    >
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <Link
          href="/"
          className="text-lg font-bold tracking-tight"
          data-testid="link-public-home"
        >
          FieldView<span className="text-primary">.Live</span>
        </Link>
        <nav className="flex items-center gap-5" aria-label="Main">
          <Link
            href={COACHES_PATH}
            className="text-sm font-medium text-muted-foreground hover:text-foreground"
            data-testid="link-public-coaches"
          >
            Coaches
          </Link>
          <Link
            href="/owners/login"
            className="text-sm font-medium text-muted-foreground hover:text-foreground"
            data-testid="link-owner-login"
          >
            Owner Login
          </Link>
        </nav>
      </div>
    </header>
  );
}
