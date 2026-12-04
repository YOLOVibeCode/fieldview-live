import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { ClockEditSheet } from '../ClockEditSheet';

describe('ClockEditSheet', () => {
  const onSave = vi.fn();
  const onClose = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    onSave.mockResolvedValue(undefined);
  });

  it('opens on the current match time', () => {
    render(
      <ClockEditSheet isOpen currentTime="18:40" onSave={onSave} onClose={onClose} />
    );
    expect(screen.getByTestId('input-clock-minutes')).toHaveValue(18);
    expect(screen.getByTestId('input-clock-seconds')).toHaveValue(40);
  });

  it('steps minutes and ten-second chunks', () => {
    render(
      <ClockEditSheet isOpen currentTime="18:40" onSave={onSave} onClose={onClose} />
    );
    fireEvent.click(screen.getByTestId('btn-clock-plus-minute'));
    fireEvent.click(screen.getByTestId('btn-clock-plus-ten'));
    expect(screen.getByTestId('input-clock-minutes')).toHaveValue(19);
    expect(screen.getByTestId('input-clock-seconds')).toHaveValue(50);
  });

  it('saves total seconds for the linesman time', async () => {
    render(
      <ClockEditSheet isOpen currentTime="00:00" onSave={onSave} onClose={onClose} />
    );
    fireEvent.change(screen.getByTestId('input-clock-minutes'), { target: { value: '22' } });
    fireEvent.change(screen.getByTestId('input-clock-seconds'), { target: { value: '15' } });
    fireEvent.click(screen.getByTestId('btn-set-clock'));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(22 * 60 + 15));
  });

  it('starts or pauses the clock when the page allows it', async () => {
    const onToggleRunning = vi.fn().mockResolvedValue(undefined);
    const { rerender } = render(
      <ClockEditSheet isOpen currentTime="10:00" onSave={onSave} onClose={onClose} clockRunning onToggleRunning={onToggleRunning} />
    );
    expect(screen.getByTestId('btn-clock-toggle')).toHaveTextContent('Pause clock');
    fireEvent.click(screen.getByTestId('btn-clock-toggle'));
    await waitFor(() => expect(onToggleRunning).toHaveBeenCalledTimes(1));
    expect(onSave).not.toHaveBeenCalled();

    rerender(
      <ClockEditSheet isOpen currentTime="10:00" onSave={onSave} onClose={onClose} clockRunning={false} onToggleRunning={onToggleRunning} />
    );
    expect(screen.getByTestId('btn-clock-toggle')).toHaveTextContent('Start clock');
  });

  it("shows why the server refused a start or pause", async () => {
    const onToggleRunning = vi.fn().mockRejectedValue(new Error('Buy a ticket for this game to take part.'));
    render(
      <ClockEditSheet isOpen currentTime="10:00" onSave={onSave} onClose={onClose} onToggleRunning={onToggleRunning} />
    );
    fireEvent.click(screen.getByTestId('btn-clock-toggle'));
    expect(await screen.findByTestId('error-clock')).toHaveTextContent('Buy a ticket');
  });

  it('has no start/pause button without a handler', () => {
    render(<ClockEditSheet isOpen currentTime="10:00" onSave={onSave} onClose={onClose} />);
    expect(screen.queryByTestId('btn-clock-toggle')).toBeNull();
  });
});
