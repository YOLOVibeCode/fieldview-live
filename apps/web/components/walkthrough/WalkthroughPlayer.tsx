'use client';

/**
 * A practice run a coach taps through: their phone beside the parents' pages,
 * one thing to do at a time. Everything here is made up and stays in the
 * browser: no account, no API call, no real team.
 */

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import { cn } from '@/lib/utils';
import { frameAt } from '@/lib/walkthroughs/frame';
import { practiceTime } from '@/lib/walkthroughs/time';
import type { Walkthrough } from '@/lib/walkthroughs/types';

import { CoachPhone } from './CoachPhone';
import { ParentsPage } from './ParentsPage';
import { ACTION_BUTTON } from './styles';

const QUIET_BUTTON =
  'min-h-[44px] px-2 text-sm font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground disabled:no-underline disabled:opacity-40';

interface WalkthroughPlayerProps {
  walkthrough: Walkthrough;
  /** The next demo to try, when there is one. */
  next?: { href: string; label: string };
}

export function WalkthroughPlayer({ walkthrough, next }: WalkthroughPlayerProps) {
  const { steps, games, finish, doIt, slug } = walkthrough;
  const [done, setDone] = useState(0);
  const top = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  const frame = frameAt(walkthrough, done);
  const action = frame.step?.action ?? null;
  const compact = games.length > 1;

  // The button just pressed is gone, so move to the new step's words. On a phone
  // also line the step up under the header, so the next tap is in the same place.
  useEffect(() => {
    if (!moved.current) return;
    heading.current?.focus({ preventScroll: true });
    if (window.matchMedia?.('(max-width: 1023px)').matches) {
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      top.current?.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' });
    }
  }, [done]);

  const goTo = (target: number) => {
    moved.current = true;
    setDone(target);
  };
  const act = () => goTo(done + 1);

  // Counted by the site's visitor counter: how many coaches start, and how many finish.
  const counted: Record<string, string> =
    done === 0
      ? { 'data-umami-event': 'demo-start', 'data-umami-event-demo': slug }
      : done === steps.length - 1
        ? { 'data-umami-event': 'demo-finish', 'data-umami-event-demo': slug }
        : {};

  return (
    <section
      ref={top}
      aria-label={`Practice: ${walkthrough.title}`}
      className="scroll-mt-16"
      data-testid="walkthrough-player"
      data-step={done}
    >
      <div className="min-h-[7.5rem] space-y-1.5 sm:min-h-[7.5rem]">
        <p className="text-sm text-muted-foreground" data-testid="text-walkthrough-progress">
          {frame.step ? `Step ${done + 1} of ${steps.length}` : 'Done'}
        </p>
        <h2
          ref={heading}
          tabIndex={-1}
          className="text-xl font-bold tracking-tight focus:outline-none sm:text-2xl"
          data-testid="text-walkthrough-step"
        >
          {frame.step?.title ?? finish.title}
        </h2>
        <p className="max-w-2xl text-sm text-muted-foreground sm:text-base">{frame.step?.body ?? finish.body}</p>
        {action?.kind === 'continue' && (
          <button
            type="button"
            onClick={act}
            className={ACTION_BUTTON}
            data-testid="btn-walkthrough-continue"
            {...counted}
          >
            {action.label}
          </button>
        )}
        {!frame.step && (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3 pt-1">
            <Link
              href={doIt.href}
              className={ACTION_BUTTON}
              data-testid="link-walkthrough-do-it"
              data-umami-event="demo-do-it"
              data-umami-event-demo={slug}
            >
              {doIt.label}
            </Link>
            {next && (
              <Link
                href={next.href}
                className="text-sm font-medium underline underline-offset-4 sm:text-base"
                data-testid="link-walkthrough-next"
              >
                {next.label}
              </Link>
            )}
          </div>
        )}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] lg:gap-8">
        <div>
          <h3 className="mb-2 text-sm font-semibold">Your phone</h3>
          <CoachPhone
            clock={frame.clock}
            messages={frame.messages}
            action={action}
            onAct={act}
            actionButtonProps={counted}
          />
        </div>
        <div>
          <h3 className="mb-2 text-sm font-semibold">{compact ? 'What parents see on each page' : 'What parents see'}</h3>
          <ul className={cn('grid gap-2 sm:gap-3', compact && 'grid-cols-3')} data-testid="list-practice-pages">
            {games.map((game) => (
              <ParentsPage
                key={game.slug}
                game={game}
                startsAt={practiceTime(game.startsAt, walkthrough.timeZone)}
                showing={frame.showing.includes(game.slug)}
                soundOn={frame.sound.includes(game.slug)}
                compact={compact}
                onTapForSound={action?.kind === 'sound' && action.page === game.slug ? act : undefined}
                soundButtonProps={counted}
              />
            ))}
          </ul>
        </div>
      </div>

      <div className="mt-2 flex gap-4">
        <button
          type="button"
          className={QUIET_BUTTON}
          onClick={() => goTo(done - 1)}
          disabled={done === 0}
          data-testid="btn-walkthrough-back"
        >
          Back one step
        </button>
        <button
          type="button"
          className={QUIET_BUTTON}
          onClick={() => goTo(0)}
          disabled={done === 0}
          data-testid="btn-walkthrough-restart"
        >
          Start over
        </button>
      </div>
    </section>
  );
}
