import type { Metadata } from 'next';
import Link from 'next/link';

import { PublicHeader } from '@/components/PublicHeader';
import { WALKTHROUGHS, walkthroughPath } from '@/lib/walkthroughs';
import { RESCUE_ROWS } from '@/lib/walkthroughs/rescue';

import { COACHES_DESCRIPTION, COACHES_PATH, COACHES_TITLE, GUIDE_PATH, pageMetadata } from '../../lib/seo';

export const metadata: Metadata = {
  title: COACHES_TITLE,
  description: COACHES_DESCRIPTION,
  ...pageMetadata({ path: COACHES_PATH, title: COACHES_TITLE, description: COACHES_DESCRIPTION }),
};

export default function CoachesPage() {
  return (
    <div className="flex min-h-screen flex-col" data-testid="page-coaches">
      <PublicHeader />

      <main className="flex-1 px-4 py-10 sm:px-6 sm:py-14">
        <div className="mx-auto max-w-4xl space-y-12">
          <header className="max-w-2xl space-y-3">
            <h1 className="text-balance text-3xl font-bold tracking-tight sm:text-4xl">
              Practice a game day before the real one
            </h1>
            <p className="text-muted-foreground sm:text-lg">
              Tap through a made-up game on your phone. No account, and nothing you do here reaches a real page.
            </p>
          </header>

          <section aria-labelledby="coaches-choose" className="space-y-4">
            <h2 id="coaches-choose" className="text-xl font-semibold">
              What does your game day look like?
            </h2>
            <ul className="grid gap-4 sm:grid-cols-2" data-testid="list-walkthroughs">
              {WALKTHROUGHS.map((walkthrough) => (
                <li key={walkthrough.slug}>
                  <Link
                    href={walkthroughPath(walkthrough)}
                    className="flex h-full flex-col gap-2 rounded-lg border bg-card p-5 hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    data-testid={`link-walkthrough-${walkthrough.slug}`}
                  >
                    <span className="text-lg font-semibold">{walkthrough.choice}</span>
                    <span className="text-sm text-muted-foreground">{walkthrough.description}</span>
                    <span className="mt-auto pt-2 text-sm font-medium text-primary">
                      Practice it, about {walkthrough.minutes} minutes
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="coaches-need" className="max-w-2xl space-y-3">
            <h2 id="coaches-need" className="text-xl font-semibold">
              What you need on the day
            </h2>
            <ul className="list-disc space-y-1.5 pl-6 text-sm sm:text-base">
              <li>A camera that broadcasts. Veo connects to FieldView; another setup works with an HLS stream address.</li>
              <li>Signal at the field strong enough to send video.</li>
              <li>A phone, and a game page made ahead of time.</li>
            </ul>
            <p className="text-sm text-muted-foreground sm:text-base">
              No team page yet?{' '}
              <Link
                href={GUIDE_PATH}
                className="text-foreground underline underline-offset-4"
                data-testid="link-coaches-guide"
              >
                Set one up first
              </Link>
              .
            </p>
          </section>

          <section aria-labelledby="coaches-rescue" className="space-y-4">
            <h2 id="coaches-rescue" className="text-xl font-semibold">
              Something went wrong
            </h2>
            <div className="divide-y rounded-lg border" data-testid="list-rescue">
              {RESCUE_ROWS.map((row) => (
                <div
                  key={row.id}
                  className="grid gap-1 p-4 text-sm sm:grid-cols-[2fr_3fr] sm:gap-6 sm:text-base"
                  data-testid={`row-rescue-${row.id}`}
                >
                  <h3 className="font-semibold">{row.see}</h3>
                  <div className="space-y-1">
                    <p>{row.fix}</p>
                    <p className="text-sm text-muted-foreground">{row.why}</p>
                  </div>
                </div>
              ))}
            </div>
            <p className="text-sm text-muted-foreground" data-testid="text-texting-availability">
              Text commands are new and not on for every account yet. If yours says they are not turned on, write to{' '}
              <a href="mailto:support@fieldview.live" className="text-foreground underline underline-offset-4">
                support@fieldview.live
              </a>
              . Find live stream works for any team with Veo connected.
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
