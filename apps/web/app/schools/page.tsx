import { SMS_SUPPORT_EMAIL } from '@fieldview/data-model';
import type { Metadata } from 'next';
import Link from 'next/link';

import { OperatedBy } from '@/components/OperatedBy';

export const metadata: Metadata = {
  title: 'For schools',
  description: 'Record a school game, hand parents one watch link, and raise money later with pay-per-view.',
};

export default function SchoolsPage() {
  return (
    <div className="min-h-screen flex flex-col" data-testid="page-schools">
      <main className="flex-1 mx-auto w-full max-w-2xl px-4 py-10 sm:py-16 space-y-8">
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            <Link href="/" className="underline underline-offset-4 hover:text-foreground" data-testid="link-schools-home">
              FieldView.Live
            </Link>
          </p>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-balance">
            Record the game. Hand parents one link. They watch from anywhere.
          </h1>
          <p className="text-muted-foreground">
            A coach or parent with a Veo camera can stream a school game on FieldView and send one address instead of a
            new Veo link every week.
          </p>
        </div>

        <section aria-labelledby="heading-schools-walk">
          <h2 id="heading-schools-walk" className="font-semibold text-lg mb-3">
            How it works
          </h2>
          <ol className="list-decimal list-outside pl-6 space-y-3 text-sm sm:text-base" data-testid="list-schools-steps">
            <li data-testid="step-create-account">Create an account.</li>
            <li data-testid="step-team-page">Make your team page.</li>
            <li data-testid="step-connect-veo">Connect Veo.</li>
            <li data-testid="step-add-game">Add the game (opponent, date, home or away).</li>
            <li data-testid="step-send-link">Copy the game link and send it (text, email, or a school note).</li>
            <li data-testid="step-parents-watch">
              Parents open the link, put in a name and email, and watch.
            </li>
          </ol>
        </section>

        <section className="space-y-2 text-sm sm:text-base text-muted-foreground" aria-labelledby="heading-schools-pay">
          <h2 id="heading-schools-pay" className="font-semibold text-lg text-foreground">
            Fundraising, later
          </h2>
          <p>
            When a paywall is on, parents pay through Stripe. The school (the coach&apos;s connected account) is the
            seller. FieldView does not hold the money and does not store card numbers.
          </p>
          <p data-testid="text-first-game-free">The first game should be free.</p>
          <p data-testid="text-paid-later">
            Paid streams wait on legal review. They are not something a school can turn on today and expect money.
          </p>
        </section>

        <p>
          <Link
            href="/owners/register"
            className="inline-flex items-center justify-center rounded-lg bg-primary px-6 py-3 text-base font-semibold text-primary-foreground shadow hover:bg-primary/90"
            data-testid="link-schools-register"
          >
            Start with a free game
          </Link>
        </p>

        <footer className="pt-4 space-y-2 text-sm text-muted-foreground border-t">
          <OperatedBy />
          <p>
            Support:{' '}
            <a
              href={`mailto:${SMS_SUPPORT_EMAIL}`}
              className="underline underline-offset-4 hover:text-foreground"
              data-testid="link-schools-support"
            >
              {SMS_SUPPORT_EMAIL}
            </a>
          </p>
          <nav className="flex flex-wrap gap-4" aria-label="Policies">
            <Link href="/sms" className="underline underline-offset-4 hover:text-foreground" data-testid="link-schools-sms">
              Text messages
            </Link>
            <Link
              href="/privacy"
              className="underline underline-offset-4 hover:text-foreground"
              data-testid="link-schools-privacy"
            >
              Privacy Policy
            </Link>
            <Link href="/terms" className="underline underline-offset-4 hover:text-foreground" data-testid="link-schools-terms">
              Terms of Service
            </Link>
          </nav>
        </footer>
      </main>
    </div>
  );
}
