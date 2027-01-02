import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { TapForSoundButton } from '../TapForSound';

describe('TapForSoundButton', () => {
  it('says Tap for sound and calls onTap', () => {
    const onTap = vi.fn();
    render(<TapForSoundButton onTap={onTap} />);

    fireEvent.click(screen.getByRole('button', { name: /tap for sound/i }));

    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it('keeps the tap from reaching the video underneath', () => {
    const onVideoClick = vi.fn();
    render(
      <div onClick={onVideoClick}>
        <TapForSoundButton onTap={vi.fn()} />
      </div>
    );

    fireEvent.click(screen.getByTestId('btn-tap-for-sound'));

    expect(onVideoClick).not.toHaveBeenCalled();
  });
});
