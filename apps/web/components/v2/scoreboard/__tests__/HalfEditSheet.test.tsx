import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { HalfEditSheet } from '../HalfEditSheet';

describe('HalfEditSheet', () => {
  const onSave = vi.fn();
  const onClose = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    onSave.mockResolvedValue(undefined);
  });

  it('offers the soccer halves and extra time from the sport spec', () => {
    render(<HalfEditSheet isOpen sportId="soccer" onSave={onSave} onClose={onClose} />);
    expect(screen.getByTestId('btn-half-1')).toHaveTextContent('1st Half');
    expect(screen.getByTestId('btn-half-2')).toHaveTextContent('2nd Half');
    expect(screen.getByTestId('btn-half-3')).toHaveTextContent('ET');
  });

  it('saves the chosen half and leaves the clock alone', async () => {
    render(<HalfEditSheet isOpen sportId="soccer" onSave={onSave} onClose={onClose} />);
    fireEvent.click(screen.getByTestId('btn-half-2'));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(2));
    expect(onClose).toHaveBeenCalled();
  });
});
