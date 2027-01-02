import type { PhoneMessage, Walkthrough, WalkthroughFrame } from './types';

/**
 * What is on screen once the first `done` steps are finished. Worked out from
 * the start every time, so going back a step needs nothing to be undone.
 */
export function frameAt(walkthrough: Pick<Walkthrough, 'steps'>, done: number): WalkthroughFrame {
  const { steps } = walkthrough;
  let messages: PhoneMessage[] = [];
  let showing: readonly string[] = [];
  let sound: readonly string[] = [];

  const last = Math.min(done, steps.length - 1);
  for (let index = 0; index <= last; index += 1) {
    const { scene, action } = steps[index];
    if (scene) {
      messages = [];
      showing = scene.showing;
      sound = [];
    }
    if (index >= done) break;
    switch (action.kind) {
      case 'broadcast':
        showing = [...new Set([...showing, ...action.fills])];
        break;
      case 'text':
        messages = [
          ...messages,
          { from: 'coach', text: action.turn.text },
          { from: 'fieldview', text: action.turn.reply },
        ];
        showing = action.turn.showing;
        break;
      case 'sound':
        sound = [...sound, action.page];
        break;
      case 'continue':
        break;
    }
  }

  return {
    step: done < steps.length ? steps[done] : null,
    clock: steps[last].clock,
    messages,
    showing,
    sound,
  };
}
