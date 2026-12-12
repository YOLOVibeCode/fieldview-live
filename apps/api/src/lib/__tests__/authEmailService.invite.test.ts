/**
 * The invitation to help run a team account. The account name is typed by a coach and goes into an
 * email to someone else, so it must never reach the page as markup.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthEmailService } from '../authEmailService';

const sendEmail = vi.fn().mockResolvedValue(undefined);
vi.mock('../email', () => ({ getEmailProvider: () => ({ sendEmail }) }));

type Sent = { to: string; subject: string; html: string; text: string };
const lastSent = (): Sent => (sendEmail.mock.calls as unknown[][]).at(-1)![0] as Sent;

beforeEach(() => {
  sendEmail.mockClear();
});

describe('sendOwnerInviteEmail', () => {
  const service = new AuthEmailService();

  it('links to the set-password page with the token, marked as an invitation', async () => {
    await service.sendOwnerInviteEmail({
      to: 'parent@example.com',
      token: 'abc123',
      accountName: 'TCHS Boosters',
      invitedBy: 'coach@example.com',
      level: 'manager',
    });

    const sent = lastSent();
    expect(sent.to).toBe('parent@example.com');
    expect(sent.subject).toContain('TCHS Boosters');
    expect(sent.html).toContain('/reset-password?token=abc123&invite=1');
    expect(sent.text).toContain('/reset-password?token=abc123&invite=1');
  });

  it('says what the person can do and who invited them', async () => {
    await service.sendOwnerInviteEmail({
      to: 'parent@example.com',
      token: 't',
      accountName: 'TCHS Boosters',
      invitedBy: 'coach@example.com',
      level: 'manager',
    });
    await service.sendOwnerInviteEmail({
      to: 'parent@example.com',
      token: 't',
      accountName: 'TCHS Boosters',
      invitedBy: 'coach@example.com',
      level: 'owner',
    });

    expect(lastSent().text).toContain('Owner');
    expect(lastSent().text).toContain('coach@example.com');
    expect(lastSent().text).toContain('7 days');
  });

  it('escapes the account name and the inviter in the HTML', async () => {
    await service.sendOwnerInviteEmail({
      to: 'parent@example.com',
      token: 't',
      accountName: '<script>alert(1)</script> & Co',
      invitedBy: '"><img src=x>',
      level: 'manager',
    });

    const { html } = lastSent();
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img src=x>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &amp; Co');
  });

  it('lets a failed send reach the caller', async () => {
    sendEmail.mockRejectedValueOnce(new Error('smtp down'));

    await expect(
      service.sendOwnerInviteEmail({ to: 'a@example.com', token: 't', accountName: 'A', invitedBy: 'b@example.com', level: 'manager' }),
    ).rejects.toThrow('smtp down');
  });
});
