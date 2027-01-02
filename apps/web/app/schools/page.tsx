import { platformFeePercentLabel } from '@fieldview/data-model';
import type { Metadata } from 'next';
import Link from 'next/link';

import { PublicHeader } from '@/components/PublicHeader';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { fetchPlatformFeeBps } from '@/lib/platform-fee';

import { COACHES_PATH, pageMetadata } from '../../lib/seo';

const SCHOOLS_TITLE = 'Live Stream School Games for Parents';
const SCHOOLS_DESCRIPTION =
  'Record a school game, hand parents one watch link, and raise money with pay-per-view. Works with a Veo camera.';

export const metadata: Metadata = {
  title: SCHOOLS_TITLE,
  description: SCHOOLS_DESCRIPTION,
  ...pageMetadata({ path: '/schools', title: SCHOOLS_TITLE, description: SCHOOLS_DESCRIPTION }),
};

export default async function SchoolsPage() {
  const feeLabel = platformFeePercentLabel(await fetchPlatformFeeBps());
  return (
    <div className="min-h-screen flex flex-col" data-testid="page-schools">
      <PublicHeader />

      <main className="flex-1 flex items-start justify-center px-4 py-10 sm:py-16">
        <Card className="w-full max-w-xl shadow-lg" data-testid="card-schools">
          <CardHeader className="space-y-3">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-balance">
              Record the game. Hand parents one link. They watch from anywhere.
            </h1>
            <p className="text-muted-foreground text-sm sm:text-base">
              A coach or parent with a Veo camera can stream a school game on FieldView and send one address instead of a
              new Veo link every week.
            </p>
          </CardHeader>
          <CardContent className="space-y-6">
            <section aria-labelledby="heading-schools-walk">
              <h2 id="heading-schools-walk" className="font-semibold text-lg mb-3">
                How it works
              </h2>
              <ol
                className="list-decimal list-outside pl-6 divide-y rounded-md border text-sm sm:text-base"
                data-testid="list-schools-steps"
              >
                <li className="px-3 py-2.5" data-testid="step-create-account">
                  Create an account.
                </li>
                <li className="px-3 py-2.5" data-testid="step-team-page">
                  Make your team page.
                </li>
                <li className="px-3 py-2.5" data-testid="step-connect-veo">
                  Connect Veo.
                </li>
                <li className="px-3 py-2.5" data-testid="step-add-game">
                  Add the game (opponent, date, home or away).
                </li>
                <li className="px-3 py-2.5" data-testid="step-send-link">
                  Copy the game link and send it (text, email, or a school note).
                </li>
                <li className="px-3 py-2.5" data-testid="step-parents-watch">
                  Parents open the link and watch. A free game needs no sign-up.
                </li>
              </ol>
              <p className="mt-3 text-sm sm:text-base">
                <Link
                  href={COACHES_PATH}
                  className="font-medium underline underline-offset-4"
                  data-testid="link-schools-coaches"
                >
                  Practice a game day first
                </Link>
                , with no account.
              </p>
            </section>

            <section className="space-y-2 text-sm sm:text-base text-muted-foreground" aria-labelledby="heading-schools-pay">
              <h2 id="heading-schools-pay" className="font-semibold text-lg text-foreground">
                Raise money with paid games
              </h2>
              <p data-testid="text-paid-how">
                Connect payments in your account (agree to the terms, then connect payouts). Then set a price on a game.
                Parents pay once to watch it.
              </p>
              <p data-testid="text-paid-split">
                Parents pay through Stripe. The school (the coach&apos;s connected account) is the seller and gets the
                money directly. FieldView takes a {feeLabel} platform fee, does not hold the money, and does not store card
                numbers.
              </p>
              <p data-testid="text-first-game-free">
                Tip: make the first game free so parents get used to the link, then charge for the next one.
              </p>
            </section>

            <p>
              <Link
                href="/owners/register"
                className="inline-flex items-center justify-center rounded-lg bg-primary px-6 py-3 text-base font-semibold text-primary-foreground shadow hover:bg-primary/90"
                data-testid="link-schools-register"
                data-umami-event="signup-click"
              >
                Start with a free game
              </Link>
            </p>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
