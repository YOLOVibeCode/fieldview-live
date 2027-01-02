import type { PracticeGame, PracticeText } from '@fieldview/data-model';

/** The one thing the coach does on a step. */
export type WalkthroughAction =
  /** Start the camera's broadcast. `fills` are the pages that then fill in by themselves. */
  | { kind: 'broadcast'; title: string; fills: readonly string[] }
  /** Send a text. The words, the reply and the pages come from @fieldview/data-model. */
  | { kind: 'text'; turn: PracticeText }
  /** Tap for sound on a parents' page. */
  | { kind: 'sound'; page: string }
  | { kind: 'continue'; label: string };

export interface WalkthroughStep {
  /** The time on the coach's phone. */
  clock: string;
  title: string;
  body: string;
  action: WalkthroughAction;
  /** Starts a new scene: an empty phone, and only these pages showing the broadcast. */
  scene?: { showing: readonly string[] };
}

export interface Walkthrough {
  slug: string;
  /** Plain words for the choice on the Coaches page. */
  choice: string;
  title: string;
  description: string;
  /** One sentence that puts the coach in the moment. */
  moment: string;
  minutes: number;
  games: readonly PracticeGame[];
  timeZone: string;
  steps: readonly WalkthroughStep[];
  finish: { title: string; body: string };
  /** The same walk, written out. */
  written: readonly string[];
  /** The matching screen in the coach's own account. */
  doIt: { href: string; label: string; note: string };
}

export interface PhoneMessage {
  from: 'coach' | 'fieldview';
  text: string;
}

/** Everything on screen at one step. */
export interface WalkthroughFrame {
  /** Null once every step is done. */
  step: WalkthroughStep | null;
  clock: string;
  messages: readonly PhoneMessage[];
  /** Slugs of the pages showing the broadcast. */
  showing: readonly string[];
  /** Slugs of the pages with sound on. */
  sound: readonly string[];
}
