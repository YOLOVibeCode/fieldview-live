import Link from 'next/link';

import { OperatedBy } from '@/components/OperatedBy';
import { PublicHeader } from '@/components/PublicHeader';

export default function HomePage() {
  return (
    <div className="min-h-screen flex flex-col" data-testid="container-home">
      <PublicHeader />

      <main className="flex-1 flex flex-col items-center justify-center px-4 sm:px-6 lg:px-8 py-12 sm:py-16 lg:py-24 gradient-primary">
        <div className="text-center max-w-3xl mx-auto space-y-6 sm:space-y-8">
          <div className="space-y-3">
            <h1 className="text-3xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-balance">
              Record the game. Hand parents one link. They watch from anywhere.
            </h1>
            <p className="text-base sm:text-lg text-muted-foreground text-balance" data-testid="text-project-nature">
              FieldView.Live helps stream owners share a single stable link for a team or event. You can keep streams{' '}
              <strong className="text-foreground">free</strong> or enable a{' '}
              <strong className="text-foreground">pay-per-view</strong> paywall for fundraising and monetization.
            </p>
            <p className="text-sm sm:text-base text-muted-foreground" data-testid="text-project-nature-security">
              Payments are processed securely by Stripe through the Noctusoft Store; FieldView.Live does{' '}
              <strong className="text-foreground">not</strong> store card numbers or CVVs.
            </p>
          </div>

          <div className="flex flex-col items-center gap-3 pt-2">
            <Link
              href="/owners/register"
              className="inline-flex items-center justify-center rounded-lg bg-primary px-8 py-4 text-base sm:text-lg font-semibold text-primary-foreground shadow-lg hover:bg-primary/90 transition-all duration-200 hover:shadow-xl active:scale-[0.98]"
              data-testid="link-owner-register"
            >
              Get Started
            </Link>
            <Link
              href="/schools"
              className="text-sm sm:text-base font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground"
              data-testid="link-for-schools"
            >
              For schools
            </Link>
          </div>

          <section
            className="max-w-2xl mx-auto pt-6 sm:pt-8 space-y-2 text-sm sm:text-base text-muted-foreground"
            aria-labelledby="heading-about-business"
            data-testid="section-about-business"
          >
            <h2 id="heading-about-business" className="font-semibold text-base sm:text-lg text-foreground">
              About FieldView.Live
            </h2>
            <p>
              FieldView.Live streams youth sports games. Teams and event owners share one link; parents and fans watch
              free or buy a game.
            </p>
            <OperatedBy />
            <p>
              Support:{' '}
              <a
                href="mailto:support@fieldview.live"
                className="underline underline-offset-4 hover:text-foreground"
                data-testid="link-about-support-email"
              >
                support@fieldview.live
              </a>
            </p>
            <nav className="flex flex-wrap gap-4 justify-center" aria-label="Policies">
              <Link href="/sms" className="underline underline-offset-4 hover:text-foreground" data-testid="link-about-sms">
                Text messages
              </Link>
              <Link
                href="/privacy"
                className="underline underline-offset-4 hover:text-foreground"
                data-testid="link-about-privacy"
              >
                Privacy Policy
              </Link>
              <Link href="/terms" className="underline underline-offset-4 hover:text-foreground" data-testid="link-about-terms">
                Terms of Service
              </Link>
            </nav>
          </section>
        </div>
      </main>
    </div>
  );
}
