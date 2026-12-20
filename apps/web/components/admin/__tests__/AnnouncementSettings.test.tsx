import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { AdminAnnouncement } from '@/lib/api-client';

import { AnnouncementSettings, type AnnouncementApi } from '../AnnouncementSettings';

function row(over: Partial<AdminAnnouncement> = {}): AdminAnnouncement {
  return {
    id: 'a-1',
    message: 'Scoreboards are back.',
    createdAt: '2026-12-16T15:00:00.000Z',
    expiresAt: '2026-12-17T15:00:00.000Z',
    endedAt: null,
    status: 'active',
    ...over,
  };
}

function fakeApi(over: Partial<AnnouncementApi> = {}, rows: AdminAnnouncement[] = []): AnnouncementApi {
  return {
    list: vi.fn().mockResolvedValue({ announcements: rows, maxLength: 500, maxHours: 720 }),
    create: vi.fn().mockImplementation((input: { message: string }) => Promise.resolve(row({ id: 'a-new', message: input.message }))),
    end: vi.fn().mockImplementation((id: string) => Promise.resolve(row({ id, status: 'ended' }))),
    ...over,
  };
}

describe('AnnouncementSettings', () => {
  it('says so when nothing has been posted', async () => {
    render(<AnnouncementSettings api={fakeApi()} />);
    expect(await screen.findByTestId('announcement-empty')).toBeInTheDocument();
  });

  it('posts the message for a day by default, then shows the refreshed list', async () => {
    const api = fakeApi();
    (api.list as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({ announcements: [], maxLength: 500, maxHours: 720 })
      .mockResolvedValue({ announcements: [row({ id: 'a-new', message: 'Chat is now per game.' })], maxLength: 500, maxHours: 720 });
    render(<AnnouncementSettings api={api} />);
    await screen.findByTestId('announcement-empty');

    fireEvent.change(screen.getByTestId('input-announcement-message'), { target: { value: '  Chat is now per game.  ' } });
    fireEvent.click(screen.getByTestId('btn-post-announcement'));

    await waitFor(() => expect(api.create).toHaveBeenCalledWith({ message: 'Chat is now per game.', hours: 24 }));
    expect(await screen.findByTestId('announcement-a-new')).toHaveTextContent('Chat is now per game.');
    expect(screen.getByTestId('announcement-posted')).toBeInTheDocument();
    expect(screen.getByTestId('input-announcement-message')).toHaveValue('');
  });

  it('posts one that stays until it is ended', async () => {
    const api = fakeApi();
    render(<AnnouncementSettings api={api} />);
    await screen.findByTestId('announcement-empty');

    fireEvent.change(screen.getByTestId('input-announcement-message'), { target: { value: 'Welcome to FieldView.' } });
    fireEvent.change(screen.getByTestId('select-announcement-duration'), { target: { value: '' } });
    fireEvent.click(screen.getByTestId('btn-post-announcement'));

    await waitFor(() => expect(api.create).toHaveBeenCalledWith({ message: 'Welcome to FieldView.', hours: null }));
  });

  it('will not post an empty message', async () => {
    const api = fakeApi();
    render(<AnnouncementSettings api={api} />);
    await screen.findByTestId('announcement-empty');

    expect(screen.getByTestId('btn-post-announcement')).toBeDisabled();
    fireEvent.change(screen.getByTestId('input-announcement-message'), { target: { value: '   ' } });
    expect(screen.getByTestId('btn-post-announcement')).toBeDisabled();
    fireEvent.submit(screen.getByTestId('form-announcement'));
    expect(api.create).not.toHaveBeenCalled();
  });

  it('keeps the text and says why when posting is refused', async () => {
    const api = fakeApi({ create: vi.fn().mockRejectedValue(new Error('Super admin access required')) });
    render(<AnnouncementSettings api={api} />);
    await screen.findByTestId('announcement-empty');

    fireEvent.change(screen.getByTestId('input-announcement-message'), { target: { value: 'Hello everyone' } });
    fireEvent.click(screen.getByTestId('btn-post-announcement'));

    expect(await screen.findByTestId('error-announcement')).toHaveTextContent('Super admin access required');
    expect(screen.getByTestId('input-announcement-message')).toHaveValue('Hello everyone');
  });

  it('ends a showing announcement, and offers no End button on ones that are over', async () => {
    const api = fakeApi({}, [row(), row({ id: 'a-old', status: 'expired' }), row({ id: 'a-cut', status: 'ended' })]);
    render(<AnnouncementSettings api={api} />);

    expect(await screen.findByTestId('announcement-status-a-1')).toHaveTextContent('Showing now');
    expect(screen.getByTestId('announcement-status-a-old')).toHaveTextContent('Ran out');
    expect(screen.getByTestId('announcement-status-a-cut')).toHaveTextContent('Ended');
    expect(screen.queryByTestId('btn-end-announcement-a-old')).not.toBeInTheDocument();
    expect(screen.queryByTestId('btn-end-announcement-a-cut')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('btn-end-announcement-a-1'));

    await waitFor(() => expect(api.end).toHaveBeenCalledWith('a-1'));
    await waitFor(() => expect(api.list).toHaveBeenCalledTimes(2));
  });

  it('says so when the list cannot be loaded', async () => {
    render(<AnnouncementSettings api={fakeApi({ list: vi.fn().mockRejectedValue(new Error('Please sign in to continue.')) })} />);
    expect(await screen.findByTestId('error-announcement')).toHaveTextContent('Please sign in to continue.');
  });
});
