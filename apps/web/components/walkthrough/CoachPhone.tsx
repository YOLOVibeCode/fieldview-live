import { useEffect, useRef } from 'react';

import { cn } from '@/lib/utils';
import type { PhoneMessage, WalkthroughAction } from '@/lib/walkthroughs/types';

import { ACTION_BUTTON } from './styles';

interface CoachPhoneProps {
  clock: string;
  messages: readonly PhoneMessage[];
  action: WalkthroughAction | null;
  onAct: () => void;
  actionButtonProps?: Record<string, string>;
}

/** The coach's phone: the camera's app when a broadcast starts, otherwise the texts. */
export function CoachPhone({ clock, messages, action, onAct, actionButtonProps }: CoachPhoneProps) {
  const log = useRef<HTMLDivElement>(null);
  const camera = action?.kind === 'broadcast';

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages.length]);

  return (
    <section
      className="flex flex-col overflow-hidden rounded-2xl border-4 border-border bg-background lg:h-[26rem]"
      aria-label="Your phone"
      data-testid="panel-coach-phone"
    >
      <div className="flex items-baseline justify-between border-b px-4 py-2 text-sm">
        <span className="font-semibold">{camera ? 'Camera app' : 'Texts with FieldView'}</span>
        <span className="tabular-nums text-muted-foreground" data-testid="text-practice-clock">
          {clock}
        </span>
      </div>

      {camera ? (
        <div className="flex flex-1 flex-col justify-center gap-4 p-4">
          <div>
            <p className="text-sm text-muted-foreground">Title</p>
            <p className="mt-1 rounded-md border bg-card px-3 py-2 text-base" data-testid="text-broadcast-title">
              {action.title}
            </p>
          </div>
          <button
            type="button"
            onClick={onAct}
            className={ACTION_BUTTON}
            data-testid="btn-walkthrough-broadcast"
            {...actionButtonProps}
          >
            Start the broadcast
          </button>
        </div>
      ) : (
        <>
          <div
            ref={log}
            role="log"
            aria-label="Texts"
            tabIndex={0}
            className="flex max-h-[11rem] min-h-[6rem] flex-1 flex-col gap-2 overflow-y-auto p-3 lg:max-h-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            data-testid="list-practice-texts"
          >
            {messages.length === 0 && (
              <p className="m-auto text-center text-sm text-muted-foreground" data-testid="empty-practice-texts">
                No texts yet.
              </p>
            )}
            {messages.map((message, index) => (
              <p
                key={index}
                className={cn(
                  'max-w-[88%] whitespace-pre-line break-words rounded-2xl px-3 py-2 text-sm',
                  message.from === 'coach' ? 'self-end bg-primary text-primary-foreground' : 'self-start bg-secondary'
                )}
                data-testid={`text-from-${message.from}`}
              >
                <span className="sr-only">{message.from === 'coach' ? 'You: ' : ''}</span>
                {message.text}
              </p>
            ))}
          </div>
          {action?.kind === 'text' && (
            <div className="flex items-center gap-2 border-t p-2">
              <p
                className="flex-1 rounded-2xl border bg-card px-3 py-2 text-sm"
                data-testid="text-practice-draft"
              >
                {action.turn.text}
              </p>
              <button
                type="button"
                onClick={onAct}
                className={ACTION_BUTTON}
                data-testid="btn-walkthrough-send"
                aria-label={`Send “${action.turn.text}”`}
                {...actionButtonProps}
              >
                Send
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
