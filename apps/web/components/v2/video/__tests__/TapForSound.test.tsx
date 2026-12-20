import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { TapForSoundButton, turnSoundOn, useSoundPrompt, type SoundControls } from '../TapForSound';

describe('TapForSoundButton', () => {
  it('renders nothing while hidden', () => {
    render(<TapForSoundButton visible={false} onTap={vi.fn()} />);
    expect(screen.queryByTestId('btn-tap-for-sound')).toBeNull();
  });

  it('shows a big labelled button that turns sound on', () => {
    const onTap = vi.fn();
    render(<TapForSoundButton visible onTap={onTap} />);

    const button = screen.getByTestId('btn-tap-for-sound');
    expect(button).toHaveTextContent('Tap for sound');
    expect(button).toHaveAccessibleName('Turn sound on');

    fireEvent.click(button);
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it('keeps the tap from reaching the video underneath', () => {
    const onVideoClick = vi.fn();
    render(
      <div onClick={onVideoClick}>
        <TapForSoundButton visible onTap={vi.fn()} />
      </div>
    );

    fireEvent.click(screen.getByTestId('btn-tap-for-sound'));
    expect(onVideoClick).not.toHaveBeenCalled();
  });
});

describe('useSoundPrompt', () => {
  it('waits until a muted stream is playing', () => {
    const { result } = renderHook(() => useSoundPrompt(true));
    expect(result.current.visible).toBe(false);

    act(() => result.current.markPlaying());
    expect(result.current.visible).toBe(true);
  });

  it('goes away for good once sound has been on', () => {
    const { result } = renderHook(() => useSoundPrompt(true));
    act(() => result.current.markPlaying());

    act(() => result.current.markHeard());
    expect(result.current.visible).toBe(false);

    // The viewer mutes again on purpose: no prompt.
    act(() => result.current.noteVolume(true, 1));
    expect(result.current.visible).toBe(false);
  });

  it('goes away when sound is turned on from the player controls', () => {
    const { result } = renderHook(() => useSoundPrompt(true));
    act(() => result.current.markPlaying());

    act(() => result.current.noteVolume(false, 0.8));
    expect(result.current.visible).toBe(false);
  });

  it('stays while the player is unmuted at volume zero', () => {
    const { result } = renderHook(() => useSoundPrompt(true));
    act(() => result.current.markPlaying());

    act(() => result.current.noteVolume(false, 0));
    expect(result.current.visible).toBe(true);
  });

  it('never shows for a stream that starts with sound', () => {
    const { result } = renderHook(() => useSoundPrompt(false));
    act(() => result.current.markPlaying());
    expect(result.current.visible).toBe(false);
  });
});

describe('turnSoundOn', () => {
  const media = (overrides: Partial<SoundControls> = {}): SoundControls => ({
    muted: true,
    volume: 1,
    paused: false,
    play: vi.fn(() => Promise.resolve()),
    ...overrides,
  });

  it('unmutes and leaves a playing video alone', () => {
    const play = vi.fn(() => Promise.resolve());
    const m = media({ play });
    turnSoundOn(m);
    expect(m.muted).toBe(false);
    expect(m.volume).toBe(1);
    expect(play).not.toHaveBeenCalled();
  });

  it('raises a zero volume so the tap is heard', () => {
    const m = media({ volume: 0 });
    turnSoundOn(m);
    expect(m.volume).toBe(1);
  });

  it('starts a paused video', () => {
    const play = vi.fn(() => Promise.resolve());
    turnSoundOn(media({ paused: true, play }));
    expect(play).toHaveBeenCalledTimes(1);
  });

  it('swallows a refused play', async () => {
    const m = media({ paused: true, play: vi.fn(() => Promise.reject(new Error('NotAllowedError'))) });
    expect(() => turnSoundOn(m)).not.toThrow();
    await Promise.resolve();
  });

  it('does nothing without a player', () => {
    expect(() => turnSoundOn(null)).not.toThrow();
  });
});
