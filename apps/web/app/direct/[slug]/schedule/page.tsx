/**
 * A team's schedule page: every game, and no video. On a phone the stream page is too tight to
 * read a schedule under the player, so its Schedule tab comes here; Watch on a live game opens
 * that game's own page.
 *
 * /direct/{slug}/schedule (e.g. /direct/tchs/schedule)
 */

import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';

import { TeamSchedulePage } from '@/components/v2/schedule/TeamSchedulePage';

interface ScheduleRouteProps {
  params: { slug: string };
}

export function generateMetadata({ params }: ScheduleRouteProps): Metadata {
  return { title: `${(params.slug || '').toUpperCase()} schedule · FieldView.Live` };
}

export default function ScheduleRoute({ params }: ScheduleRouteProps) {
  const slug = params.slug || '';
  if (slug !== slug.toLowerCase()) redirect(`/direct/${slug.toLowerCase()}/schedule`);

  return (
    <Suspense fallback={null}>
      <TeamSchedulePage parentSlug={slug} />
    </Suspense>
  );
}
