import { NextResponse, type NextRequest } from 'next/server';

import { NOINDEX_HEADER_VALUE, isTeamPagePath } from './lib/seo';

/**
 * Pages that show a team's or a kid's game (/direct, /lite, /watch, /stream,
 * /play, /game, /tchs and /<org>/<team>) carry X-Robots-Tag: noindex, nofollow
 * on every host. The route layouts set the same in a robots meta tag; the
 * header holds even if a page's metadata is missed.
 */
export function middleware(request: NextRequest): NextResponse {
  const response = NextResponse.next();
  if (isTeamPagePath(request.nextUrl.pathname)) {
    response.headers.set('X-Robots-Tag', NOINDEX_HEADER_VALUE);
  }
  return response;
}

export const config = {
  // Pages only: skip Next assets, API routes and files with an extension.
  matcher: ['/((?!_next/|api/|.*\\..*).*)'],
};
