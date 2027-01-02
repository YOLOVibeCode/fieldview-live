import type { Metadata } from 'next';
import Link from 'next/link';

import { PublicHeader } from '@/components/PublicHeader';

import {
  COACHES_PATH,
  GUIDE_DESCRIPTION,
  GUIDE_PATH,
  GUIDE_TITLE,
  guideJsonLd,
  jsonLdScript,
  pageMetadata,
} from '../../../lib/seo';

export const metadata: Metadata = {
  title: GUIDE_TITLE,
  description: GUIDE_DESCRIPTION,
  ...pageMetadata({ path: GUIDE_PATH, title: GUIDE_TITLE, description: GUIDE_DESCRIPTION, type: 'article' }),
};

export default function LiveStreamGuidePage() {
  return (
    <div className="min-h-screen flex flex-col" data-testid="page-guide-live-stream">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(guideJsonLd()) }} />
      <PublicHeader />

      <main className="flex-1 px-4 py-10 sm:py-16">
        <article className="mx-auto max-w-2xl space-y-8 text-sm sm:text-base">
          <header className="space-y-3">
            <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-balance">{GUIDE_TITLE}</h1>
            <p className="text-muted-foreground">
              Grandparents across the country, a parent stuck at work, a player out injured: a live stream lets them
              watch the game. This checklist covers what a coach or team parent needs and how to set it up on
              FieldView.Live.
            </p>
          </header>

          <section className="space-y-3" aria-labelledby="guide-need">
            <h2 id="guide-need" className="text-xl font-semibold">
              What you need
            </h2>
            <ul className="list-disc pl-6 space-y-2">
              <li>
                A camera that streams. FieldView connects to Veo cameras, and also takes an HLS stream address (for
                example from Mux) from another setup.
              </li>
              <li>Power for the whole game, and a phone or Wi-Fi signal at the field strong enough to send video.</li>
              <li>A FieldView.Live account for the coach or team parent who runs the stream.</li>
            </ul>
          </section>

          <section className="space-y-3" aria-labelledby="guide-steps">
            <h2 id="guide-steps" className="text-xl font-semibold">
              Set it up once
            </h2>
            <ol className="list-decimal pl-6 space-y-2" data-testid="list-guide-steps">
              <li>Create an account.</li>
              <li>Make your team page. The team gets one link that stays the same all season.</li>
              <li>Connect Veo, or add your HLS stream address.</li>
              <li>Add the game: opponent, date, home or away.</li>
              <li>Copy the game link and send it by text, email, or a school note.</li>
              <li>Parents open the link and watch. A free game needs no sign-up.</li>
            </ol>
          </section>

          <section className="space-y-3" aria-labelledby="guide-paid">
            <h2 id="guide-paid" className="text-xl font-semibold">
              Free or paid games
            </h2>
            <p>
              A game can be free, or you can set a price and parents pay once to watch it. Payments go through Stripe to
              the team&apos;s own connected account, so the team is the seller and gets the money directly. FieldView takes
              a platform fee and does not hold the money or store card numbers.
            </p>
            <p>
              Tip: make the first game free so parents get used to the link, then charge for the next one.
            </p>
          </section>

          <section className="space-y-3" aria-labelledby="guide-gameday">
            <h2 id="guide-gameday" className="text-xl font-semibold">
              Game-day checklist
            </h2>
            <ul className="list-disc pl-6 space-y-2">
              <li>Send the link the day before, so parents are not hunting for it at kickoff.</li>
              <li>Charge the camera and bring a power bank, so the stream lasts the whole game.</li>
              <li>Put the camera high and near the middle of the field so both ends stay in view.</li>
              <li>Start the stream a few minutes early and open the link on your own phone to check it.</li>
              <li>Keep the score current: it shows on the video for everyone watching.</li>
            </ul>
            <p>
              <Link
                href={COACHES_PATH}
                className="underline underline-offset-4 hover:text-foreground"
                data-testid="link-guide-coaches"
              >
                Practice a game day
              </Link>{' '}
              on your phone before the real one.
            </p>
          </section>

          <section className="rounded-lg border p-4 sm:p-6 space-y-3" aria-labelledby="guide-start">
            <h2 id="guide-start" className="text-lg font-semibold">
              Ready to stream your next game?
            </h2>
            <p className="text-muted-foreground">
              Schools: see{' '}
              <Link href="/schools" className="underline underline-offset-4 hover:text-foreground">
                how FieldView works for school games
              </Link>
              .
            </p>
            <Link
              href="/owners/register"
              className="inline-flex items-center justify-center rounded-lg bg-primary px-6 py-3 text-base font-semibold text-primary-foreground shadow hover:bg-primary/90"
              data-testid="link-guide-register"
              data-umami-event="signup-click"
            >
              Get started
            </Link>
          </section>
        </article>
      </main>
    </div>
  );
}
