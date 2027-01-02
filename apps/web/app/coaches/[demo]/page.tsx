import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { PublicHeader } from '@/components/PublicHeader';
import { WalkthroughPlayer } from '@/components/walkthrough/WalkthroughPlayer';
import { WALKTHROUGHS, findWalkthrough, walkthroughPath } from '@/lib/walkthroughs';

import { COACHES_PATH, pageMetadata } from '../../../lib/seo';

interface DemoPageProps {
  params: { demo: string };
}

// dynamicParams stays on: turned off, Next hands an unknown name to the
// /<org>/<team> watch page instead of answering "not found".
export function generateStaticParams(): { demo: string }[] {
  return WALKTHROUGHS.map(({ slug }) => ({ demo: slug }));
}

export function generateMetadata({ params }: DemoPageProps): Metadata {
  const walkthrough = findWalkthrough(params.demo);
  if (!walkthrough) return {};
  const { title, description } = walkthrough;
  return { title, description, ...pageMetadata({ path: walkthroughPath(walkthrough), title, description }) };
}

export default function DemoPage({ params }: DemoPageProps) {
  const walkthrough = findWalkthrough(params.demo);
  if (!walkthrough) notFound();
  const other = WALKTHROUGHS.find((candidate) => candidate.slug !== walkthrough.slug);

  return (
    <div className="flex min-h-screen flex-col" data-testid={`page-walkthrough-${walkthrough.slug}`}>
      <PublicHeader />

      <main className="flex-1 px-4 py-6 sm:px-6 sm:py-10">
        <div className="mx-auto max-w-4xl space-y-10">
          <div className="space-y-6">
            <header className="space-y-2">
              <p className="text-sm">
                <Link
                  href={COACHES_PATH}
                  className="text-muted-foreground underline underline-offset-4 hover:text-foreground"
                  data-testid="link-all-walkthroughs"
                >
                  All practice runs
                </Link>
              </p>
              <h1 className="text-balance text-2xl font-bold tracking-tight sm:text-4xl">{walkthrough.title}</h1>
              <p className="max-w-2xl sm:text-lg" data-testid="text-walkthrough-moment">
                {walkthrough.moment}
              </p>
            </header>

            <WalkthroughPlayer
              key={walkthrough.slug}
              walkthrough={walkthrough}
              next={other && { href: walkthroughPath(other), label: `Next: ${other.choice.toLowerCase().replace(/^i /, 'I ')}` }}
            />
          </div>

          <div className="grid gap-10 border-t pt-8 sm:grid-cols-[3fr_2fr]">
            <section aria-labelledby="walkthrough-steps" className="space-y-3">
              <h2 id="walkthrough-steps" className="text-xl font-semibold">
                On the day
              </h2>
              <ol className="list-decimal space-y-2 pl-6 text-sm sm:text-base" data-testid="list-walkthrough-steps">
                {walkthrough.written.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ol>
            </section>

            <section aria-labelledby="walkthrough-real" className="space-y-3 text-sm sm:text-base">
              <h2 id="walkthrough-real" className="text-xl font-semibold">
                Do it for real
              </h2>
              <p>{walkthrough.doIt.note}</p>
              <p>
                <Link
                  href={walkthrough.doIt.href}
                  className="font-medium underline underline-offset-4"
                  data-testid="link-do-it"
                  data-umami-event="demo-do-it"
                  data-umami-event-demo={walkthrough.slug}
                >
                  {walkthrough.doIt.label}
                </Link>{' '}
                or{' '}
                <Link
                  href="/owners/register"
                  className="font-medium underline underline-offset-4"
                  data-testid="link-walkthrough-register"
                  data-umami-event="signup-click"
                >
                  create an account
                </Link>
                .
              </p>
              <p className="text-muted-foreground" data-testid="text-texting-availability">
                Text commands are new and not on for every account yet. Without them, open the game page&apos;s Admin
                Panel and press Find live stream. It puts the live stream on that page.
              </p>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
