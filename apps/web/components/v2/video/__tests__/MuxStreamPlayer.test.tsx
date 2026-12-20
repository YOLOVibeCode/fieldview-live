import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  type ReactNode,
} from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MuxStreamPlayer } from '../MuxStreamPlayer';

function mockSeekable(ranges: Array<{ start: number; end: number }>): TimeRanges {
  return {
    length: ranges.length,
    start: (i: number) => ranges[i]?.start ?? 0,
    end: (i: number) => ranges[i]?.end ?? 0,
  } as TimeRanges;
}

const mediaState = {
  currentTime: 5000,
  seekable: mockSeekable([{ start: 120, end: 5100 }]),
  duration: Number.POSITIVE_INFINITY,
};

const soundState = { muted: true, volume: 1 };

type MockMuxProps = {
  onTimeUpdate?: (e: Event) => void;
  onPlaying?: (e: Event) => void;
  onVolumeChange?: (e: Event) => void;
  streamType?: string;
  children?: ReactNode;
};

let latestMuxProps: MockMuxProps = {};

vi.mock('@mux/mux-player-react', () => ({
  default: forwardRef(function MockMuxPlayer(props: MockMuxProps, ref) {
    latestMuxProps = props;
    useImperativeHandle(ref, () => ({
      get muted() {
        return soundState.muted;
      },
      set muted(value: boolean) {
        soundState.muted = value;
      },
      get volume() {
        return soundState.volume;
      },
      set volume(value: number) {
        soundState.volume = value;
      },
      get currentTime() {
        return mediaState.currentTime;
      },
      set currentTime(value: number) {
        mediaState.currentTime = value;
      },
      paused: false,
      play: vi.fn(),
      pause: vi.fn(),
    }));

    useEffect(() => {
      props.onTimeUpdate?.({ target: mediaState } as unknown as Event);
    }, [props]);

    return (
      <div data-testid="mock-mux" data-stream-type={props.streamType} />
    );
  }),
}));

describe('MuxStreamPlayer seek overlay', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mediaState.currentTime = 5000;
    mediaState.seekable = mockSeekable([{ start: 120, end: 5100 }]);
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

  it('passes live:dvr streamType to Mux element', () => {
    render(<MuxStreamPlayer playbackId="pid" streamType="live:dvr" />);
    expect(screen.getByTestId('mock-mux')).toHaveAttribute(
      'data-stream-type',
      'live:dvr'
    );
  });

  it('seeks -30s within seekable range', async () => {
    render(<MuxStreamPlayer playbackId="pid" streamType="live:dvr" />);
    await revealOverlay();
    fireEvent.click(screen.getByTestId('seek-overlay-btn--30'));
    expect(mediaState.currentTime).toBe(4970);
  });

  it('go-to-start uses seekable start not zero', async () => {
    render(<MuxStreamPlayer playbackId="pid" streamType="live:dvr" />);
    await revealOverlay();
    fireEvent.click(screen.getByTestId('seek-overlay-btn-start'));
    expect(mediaState.currentTime).toBe(120);
  });

  it('go-live seeks to seekable end', async () => {
    render(<MuxStreamPlayer playbackId="pid" streamType="live:dvr" />);
    await revealOverlay();
    fireEvent.click(screen.getByTestId('seek-overlay-btn-live'));
    expect(mediaState.currentTime).toBe(5100);
  });
});

describe('MuxStreamPlayer tap for sound', () => {
  beforeEach(() => {
    soundState.muted = true;
    soundState.volume = 1;
  });

  const startPlaying = (): void => {
    act(() => {
      latestMuxProps.onPlaying?.(new Event('playing'));
    });
  };

  it('shows Tap for sound once the muted stream plays', () => {
    render(<MuxStreamPlayer playbackId="pid" streamType="live" />);
    expect(screen.queryByTestId('btn-tap-for-sound')).toBeNull();

    startPlaying();

    expect(screen.getByTestId('btn-tap-for-sound')).toBeInTheDocument();
  });

  it('turns sound on with one tap and hides the button', () => {
    render(<MuxStreamPlayer playbackId="pid" streamType="live" />);
    startPlaying();

    fireEvent.click(screen.getByTestId('btn-tap-for-sound'));

    expect(soundState.muted).toBe(false);
    expect(screen.queryByTestId('btn-tap-for-sound')).toBeNull();
  });

  it('hides the button when sound is turned on from the player controls', () => {
    render(<MuxStreamPlayer playbackId="pid" streamType="live" />);
    startPlaying();

    act(() => {
      latestMuxProps.onVolumeChange?.({ target: { muted: false, volume: 1 } } as unknown as Event);
    });

    expect(screen.queryByTestId('btn-tap-for-sound')).toBeNull();
  });

  it('never shows for a stream that starts with sound', () => {
    render(<MuxStreamPlayer playbackId="pid" streamType="live" muted={false} />);
    startPlaying();

    expect(screen.queryByTestId('btn-tap-for-sound')).toBeNull();
  });
});
