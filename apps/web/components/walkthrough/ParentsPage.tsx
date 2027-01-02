import type { PracticeGame } from '@fieldview/data-model';

import { cn } from '@/lib/utils';

import { DrawnPitch } from './DrawnPitch';
import { ACTION_BUTTON } from './styles';

interface ParentsPageProps {
  game: PracticeGame;
  startsAt: string;
  showing: boolean;
  soundOn: boolean;
  /** Several pages share the row, so each one is small. */
  compact: boolean;
  /** Set when tapping for sound is the step's action. */
  onTapForSound?: () => void;
  soundButtonProps?: Record<string, string>;
}

/** A game page as parents see it, drawn small. */
export function ParentsPage({
  game,
  startsAt,
  showing,
  soundOn,
  compact,
  onTapForSound,
  soundButtonProps,
}: ParentsPageProps) {
  return (
    <li
      className="overflow-hidden rounded-lg border bg-card"
      data-testid={`page-practice-${game.slug}`}
      data-showing={showing}
    >
      <div className="relative flex aspect-video items-center justify-center bg-black">
        {showing ? (
          <DrawnPitch />
        ) : (
          <p className={cn('px-1 text-center font-semibold text-white', compact ? 'text-[11px] leading-tight sm:text-sm' : 'text-lg')}>
            No game right now
          </p>
        )}
        {onTapForSound && (
          <button
            type="button"
            onClick={onTapForSound}
            className={cn(ACTION_BUTTON, 'relative')}
            data-testid="btn-walkthrough-sound"
            {...soundButtonProps}
          >
            🔇 Tap for sound
          </button>
        )}
      </div>
      <div className={cn(compact ? 'p-2 text-xs sm:text-sm' : 'p-3 text-sm')}>
        <p className="font-semibold">{game.title}</p>
        <p className="text-muted-foreground">
          {startsAt}
          {soundOn && <span data-testid={`text-sound-on-${game.slug}`}> · Sound is on</span>}
        </p>
      </div>
    </li>
  );
}
