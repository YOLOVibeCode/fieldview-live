'use client';

/**
 * Tap for sound.
 *
 * Browsers start a video by itself only when it is muted, so every stream starts
 * silent. The player's own mute button sits in a control bar most viewers never
 * open, so this big button sits on the video until the viewer turns sound on once.
 * After that it never comes back for that player, even if the viewer mutes again.
 *
 * Sound stays on the media element itself (no Web Audio): on an iPhone, video
 * sound plays even with the ring switch on silent, and Web Audio would lose that.
 */

import { useCallback, useState, type MouseEvent } from 'react';

import './tap-for-sound.css';

/** The part of a player this needs: Mux's element and Vidstack's instance both have it. */
export interface SoundControls {
  muted: boolean;
  volume: number;
  paused: boolean;
  play(): unknown;
}

/** Turns sound on from the viewer's tap, which is what lets the browser allow it. */
export function turnSoundOn(media: SoundControls | null): void {
  if (!media) return;
  media.muted = false;
  if (!(media.volume > 0)) {
    media.volume = 1;
  }
  if (media.paused) {
    const started = media.play();
    if (started && typeof (started as Promise<void>).catch === 'function') {
      (started as Promise<void>).catch(() => {
        // The browser still refused; the player shows its own play button.
      });
    }
  }
}

export interface SoundPrompt {
  /** Show the button: the stream is playing and sound has never been on. */
  visible: boolean;
  /** The stream started playing. */
  markPlaying: () => void;
  /** The player reported a mute or volume change, from any control. */
  noteVolume: (muted: boolean, volume: number) => void;
  /** The viewer tapped the button. */
  markHeard: () => void;
}

export function useSoundPrompt(startsMuted: boolean): SoundPrompt {
  const [playing, setPlaying] = useState(false);
  const [heard, setHeard] = useState(!startsMuted);

  const markPlaying = useCallback(() => setPlaying(true), []);
  const markHeard = useCallback(() => setHeard(true), []);
  const noteVolume = useCallback((muted: boolean, volume: number) => {
    if (!muted && volume > 0) {
      setHeard(true);
    }
  }, []);

  return { visible: playing && !heard, markPlaying, noteVolume, markHeard };
}

function SpeakerOffIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.25}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-6 w-6 shrink-0"
      aria-hidden
    >
      <path d="M11 5 6 9H2v6h4l5 4V5z" fill="currentColor" />
      <line x1="22" y1="9" x2="16" y2="15" />
      <line x1="16" y1="9" x2="22" y2="15" />
    </svg>
  );
}

export interface TapForSoundButtonProps {
  visible: boolean;
  onTap: () => void;
}

export function TapForSoundButton({ visible, onTap }: TapForSoundButtonProps) {
  const handleClick = useCallback(
    (event: MouseEvent<HTMLButtonElement>) => {
      // The video underneath must not also take the tap as play/pause or seek.
      event.stopPropagation();
      onTap();
    },
    [onTap]
  );

  if (!visible) return null;

  return (
    <button
      type="button"
      onClick={handleClick}
      data-testid="btn-tap-for-sound"
      aria-label="Turn sound on"
      // Phones: bottom center, clear of the first-visit hint card. Large screens: the
      // middle of the video, because a tall video's bottom edge can sit below the fold.
      className="absolute bottom-3 left-1/2 z-40 -translate-x-1/2 pointer-events-auto flex min-h-[48px] items-center rounded-full bg-white px-5 py-3 text-base font-bold text-gray-900 shadow-xl shadow-black/50 ring-2 ring-white/70 transition-transform active:scale-95 sm:bottom-5 sm:px-7 sm:py-4 sm:text-lg lg:bottom-auto lg:top-1/2 lg:-translate-y-1/2 lg:px-8 lg:py-5 lg:text-xl"
    >
      <span
        aria-hidden
        className="fv-sound-pulse absolute -inset-1 rounded-full border-2 border-white/80 motion-reduce:hidden"
      />
      <span className="relative flex items-center gap-2 whitespace-nowrap">
        <SpeakerOffIcon />
        Tap for sound
      </span>
    </button>
  );
}
