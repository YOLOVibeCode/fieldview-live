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

  it('opens on the match time of that moment, each time it is opened', () => {
    const sheet = (isOpen: boolean, currentTime: string) => (
      <ClockEditSheet isOpen={isOpen} currentTime={currentTime} onSave={onSave} onClose={onClose} />
    );
    const { rerender } = render(sheet(false, '18:40'));
    rerender(sheet(true, '20:05'));
    expect(screen.getByTestId('input-clock-minutes')).toHaveValue(20);
    expect(screen.getByTestId('input-clock-seconds')).toHaveValue(5);

    rerender(sheet(false, '21:00'));
    rerender(sheet(true, '21:30'));
    expect(screen.getByTestId('input-clock-minutes')).toHaveValue(21);
    expect(screen.getByTestId('input-clock-seconds')).toHaveValue(30);
  });

  describe('while the match clock runs on behind the open sheet', () => {
    const running = (currentTime: string) => (
      <ClockEditSheet isOpen currentTime={currentTime} clockRunning onSave={onSave} onClose={onClose} />
    );

    it('keeps the time being entered', async () => {
      const { rerender } = render(running('18:40'));
      fireEvent.click(screen.getByTestId('btn-clock-plus-minute'));
      fireEvent.change(screen.getByTestId('input-clock-seconds'), { target: { value: '5' } });

      rerender(running('18:41'));
      rerender(running('18:42'));

      expect(screen.getByTestId('input-clock-minutes')).toHaveValue(19);
      expect(screen.getByTestId('input-clock-seconds')).toHaveValue(5);
      fireEvent.click(screen.getByTestId('btn-set-clock'));
      await waitFor(() => expect(onSave).toHaveBeenCalledWith(19 * 60 + 5));
    });

    it('keeps the reason a save was refused on screen', async () => {
      onSave.mockRejectedValue(new Error('Your sign-in had run out, so that was not saved. Save it again.'));
      const { rerender } = render(running('18:40'));
      fireEvent.click(screen.getByTestId('btn-set-clock'));
      expect(await screen.findByTestId('error-clock')).toHaveTextContent('Save it again.');

      rerender(running('18:41'));

      expect(screen.getByTestId('error-clock')).toHaveTextContent('Save it again.');
    });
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
