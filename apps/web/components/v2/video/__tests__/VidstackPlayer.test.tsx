import { forwardRef, useImperativeHandle, type ReactNode } from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { VidstackPlayer } from '../VidstackPlayer';

const playerState = {
  currentTime: 5000,
  duration: Number.POSITIVE_INFINITY,
  paused: false,
  muted: true,
  volume: 1,
  seekable: {
    length: 1,
    start: () => 120,
    end: () => 5100,
  } as TimeRanges,
};

type MockPlayerProps = {
  children?: ReactNode;
  'data-testid'?: string;
  onPlaying?: () => void;
  onVolumeChange?: (detail: { muted: boolean; volume: number }) => void;
};

let latestPlayerProps: MockPlayerProps = {};

vi.mock('@vidstack/react', () => ({
  MediaPlayer: forwardRef(function MockMediaPlayer(props: MockPlayerProps, ref) {
    latestPlayerProps = props;
    useImperativeHandle(ref, () => ({
      get muted() {
        return playerState.muted;
      },
      set muted(value: boolean) {
        playerState.muted = value;
      },
      get volume() {
        return playerState.volume;
      },
      set volume(value: number) {
        playerState.volume = value;
      },
      get currentTime() {
        return playerState.currentTime;
      },
      set currentTime(value: number) {
        playerState.currentTime = value;
      },
      get duration() {
        return playerState.duration;
      },
      get seekable() {
        return playerState.seekable;
      },
      paused: playerState.paused,
      play: vi.fn(),
      pause: vi.fn(),
    }));
    return (
      <div data-testid={props['data-testid'] ?? 'vidstack-player-mock'}>
        {props.children}
      </div>
    );
  }),
  MediaProvider: () => null,
  useMediaState: (key: string) => {
    if (key === 'currentTime') return playerState.currentTime;
    if (key === 'duration') return playerState.duration;
    if (key === 'seekableStart') return 120;
    if (key === 'seekableEnd') return 5100;
    return 0;
  },
  useMediaRemote: () => ({ seek: (t: number) => { playerState.currentTime = t; } }),
}));

vi.mock('@vidstack/react/player/layouts/default', () => ({
  DefaultVideoLayout: () => null,
  defaultLayoutIcons: {},
}));

describe('VidstackPlayer seek overlay', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    playerState.currentTime = 5000;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function revealOverlay() {
    fireEvent.pointerDown(screen.getByTestId('seek-overlay-longpress-zone'), {
      button: 0,
    });
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
  }

  it('seeks -30s within seekable range', async () => {
    render(<VidstackPlayer src="https://example.com/live.m3u8" />);
    await revealOverlay();
    fireEvent.click(screen.getByTestId('seek-overlay-btn--30'));
    expect(playerState.currentTime).toBe(4970);
  });

  it('go-to-start uses seekable start', async () => {
    render(<VidstackPlayer src="https://example.com/live.m3u8" />);
    await revealOverlay();
    fireEvent.click(screen.getByTestId('seek-overlay-btn-start'));
    expect(playerState.currentTime).toBe(120);
  });

  it('go-live seeks to finite seekable end', async () => {
    render(<VidstackPlayer src="https://example.com/live.m3u8" />);
    await revealOverlay();
    fireEvent.click(screen.getByTestId('seek-overlay-btn-live'));
    expect(playerState.currentTime).toBe(5100);
    expect(Number.isFinite(playerState.currentTime)).toBe(true);
  });
});

describe('VidstackPlayer tap for sound', () => {
  beforeEach(() => {
    playerState.muted = true;
    playerState.volume = 1;
  });

  const startPlaying = (): void => {
    act(() => {
      latestPlayerProps.onPlaying?.();
    });
  };

  it('shows Tap for sound once the muted stream plays', () => {
    render(<VidstackPlayer src="https://example.com/live.m3u8" />);
    expect(screen.queryByTestId('btn-tap-for-sound')).toBeNull();

    startPlaying();

    expect(screen.getByTestId('btn-tap-for-sound')).toBeInTheDocument();
  });

  it('turns sound on with one tap and hides the button', () => {
    render(<VidstackPlayer src="https://example.com/live.m3u8" />);
    startPlaying();

    fireEvent.click(screen.getByTestId('btn-tap-for-sound'));

    expect(playerState.muted).toBe(false);
    expect(screen.queryByTestId('btn-tap-for-sound')).toBeNull();
  });

  it('hides the button when sound is turned on from the player controls', () => {
    render(<VidstackPlayer src="https://example.com/live.m3u8" />);
    startPlaying();

    act(() => {
      latestPlayerProps.onVolumeChange?.({ muted: false, volume: 1 });
    });

    expect(screen.queryByTestId('btn-tap-for-sound')).toBeNull();
  });
});
