import { fireEvent, render, screen, within } from '@testing-library/react';
import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { WALKTHROUGHS, findWalkthrough } from '@/lib/walkthroughs';

import { WalkthroughPlayer } from '../WalkthroughPlayer';

vi.mock('next/link', () => ({
  default: ({ children, href, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const ACTIONS = ['broadcast', 'send', 'sound', 'continue'].map((name) => `btn-walkthrough-${name}`);

/** The step's action button. Fails when a step has none, or more than one. */
function theAction(): HTMLElement {
  const found = ACTIONS.flatMap((id) => screen.queryAllByTestId(id));
  expect(found).toHaveLength(1);
  return found[0];
}

const act = () => fireEvent.click(theAction());

describe.each(WALKTHROUGHS.map((walkthrough) => [walkthrough.slug, walkthrough] as const))('playing %s', (_slug, walkthrough) => {
  it('has one thing to tap on every step, and can be finished', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    render(<WalkthroughPlayer walkthrough={walkthrough} />);

    walkthrough.steps.forEach((step, index) => {
      expect(screen.getByTestId('text-walkthrough-progress')).toHaveTextContent(
        `Step ${index + 1} of ${walkthrough.steps.length}`
      );
      expect(screen.getByTestId('text-walkthrough-step')).toHaveTextContent(step.title);
      act();
    });

    expect(screen.getByTestId('text-walkthrough-progress')).toHaveTextContent('Done');
    expect(screen.getByTestId('link-walkthrough-do-it')).toHaveAttribute('href', walkthrough.doIt.href);
    expect(ACTIONS.flatMap((id) => screen.queryAllByTestId(id))).toHaveLength(0);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('marks the first and last taps for the visitor counter, and no others', () => {
    render(<WalkthroughPlayer walkthrough={walkthrough} />);
    const events = walkthrough.steps.map(() => {
      const button = theAction();
      const event = button.getAttribute('data-umami-event');
      if (event) expect(button).toHaveAttribute('data-umami-event-demo', walkthrough.slug);
      fireEvent.click(button);
      return event;
    });
    expect(events).toEqual(walkthrough.steps.map((_s, i) => (i === 0 ? 'demo-start' : i === walkthrough.steps.length - 1 ? 'demo-finish' : null)));
  });
});

describe('WalkthroughPlayer', () => {
  const three = findWalkthrough('three-teams-one-camera')!;

  it('shows each page empty until the stream reaches it', () => {
    render(<WalkthroughPlayer walkthrough={three} />);
    const jv = () => screen.getByTestId('page-practice-jv');

    expect(within(jv()).getByText('No game right now')).toBeInTheDocument();
    expect(screen.getByTestId('page-practice-jv2')).toHaveAttribute('data-showing', 'true');
    act();
    act();
    act();
    expect(within(jv()).getByTestId('img-drawn-pitch')).toBeInTheDocument();
    expect(screen.getByTestId('page-practice-varsity')).toHaveAttribute('data-showing', 'false');
  });

  it('moves to the new step’s words after a tap, but not on first load', () => {
    render(<WalkthroughPlayer walkthrough={three} />);
    expect(screen.getByTestId('text-walkthrough-step')).not.toHaveFocus();
    act();
    expect(screen.getByTestId('text-walkthrough-step')).toHaveFocus();
  });

  it('goes back a step and starts over', () => {
    render(<WalkthroughPlayer walkthrough={three} />);
    expect(screen.getByTestId('btn-walkthrough-back')).toBeDisabled();
    act();
    act();
    fireEvent.click(screen.getByTestId('btn-walkthrough-back'));
    expect(screen.getByTestId('text-walkthrough-progress')).toHaveTextContent('Step 2 of 6');
    expect(screen.getAllByTestId('text-from-coach')).toHaveLength(1);
    fireEvent.click(screen.getByTestId('btn-walkthrough-restart'));
    expect(screen.getByTestId('text-walkthrough-progress')).toHaveTextContent('Step 1 of 6');
    expect(screen.getByTestId('empty-practice-texts')).toBeInTheDocument();
  });

  it('offers the next demo at the end', () => {
    render(<WalkthroughPlayer walkthrough={three} next={{ href: '/coaches/one-game-night', label: 'Next' }} />);
    three.steps.forEach(() => act());
    expect(screen.getByTestId('link-walkthrough-next')).toHaveAttribute('href', '/coaches/one-game-night');
  });
});
