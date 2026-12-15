/**
 * Authentication Email Service
 * Handles sending all authentication-related emails
 */

import { getEmailProvider } from './email';
import { logger } from './logger';

// Same fallback as receipts and watch links: a reset link must never point at localhost.
const BASE_URL = (process.env.APP_URL || 'https://fieldview.live').replace(/\/$/, '');
const FROM_EMAIL = process.env.EMAIL_FROM || 'noreply@fieldview.live';
const COMPANY_NAME = 'FieldView.Live';

/** Anything a person typed goes through this before it lands in email HTML. */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export class AuthEmailService {
  /**
   * Send password reset email
   */
  async sendPasswordResetEmail(params: {
    to: string;
    token: string;
    userType: 'owner_user' | 'admin_account';
    firstName?: string;
  }): Promise<void> {
    const { to, token, userType, firstName } = params;

    const resetUrl = `${BASE_URL}/reset-password?token=${token}`;
    const expiryMinutes = userType === 'admin_account' ? 10 : 15;

    const html = this.buildPasswordResetHtml({
      resetUrl,
      expiryMinutes,
      userType,
      firstName,
    });

    const text = this.buildPasswordResetText({
      resetUrl,
      expiryMinutes,
      userType,
      firstName,
    });

    const emailProvider = getEmailProvider();

    try {
      await emailProvider.sendEmail({
        to,
        from: FROM_EMAIL,
        subject: userType === 'admin_account' 
          ? '🔒 Admin Password Reset Request'
          : 'Reset your FieldView password',
        html,
        text,
      });

      logger.info(`Password reset email sent to ${to}`);
    } catch (error) {
      logger.error({ error }, 'Failed to send password reset email');
      throw error;
    }
  }

  /**
   * Invitation to help run a team account. The link opens the set-password page; setting a
   * password is what activates the new login.
   */
  async sendOwnerInviteEmail(params: {
    to: string;
    token: string;
    accountName: string;
    invitedBy: string;
    level: 'owner' | 'manager';
  }): Promise<void> {
    const { to, token, accountName, invitedBy, level } = params;

    const inviteUrl = `${BASE_URL}/reset-password?token=${token}&invite=1`;
    const roleName = level === 'owner' ? 'an Owner' : 'a Manager';
    const roleCan =
      level === 'owner'
        ? 'Owners can do everything: schedule games, set prices, connect payouts and add or remove people.'
        : 'Managers can schedule games, set stream links and run the scoreboard.';

    const safeAccount = escapeHtml(accountName);
    const safeInviter = escapeHtml(invitedBy);

    const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>You're invited</title></head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; background-color: #0f172a; color: #e2e8f0;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #0f172a;">
    <tr><td align="center" style="padding: 40px 20px;">
      <table width="600" cellpadding="0" cellspacing="0" style="background-color: #1e293b; border-radius: 8px; overflow: hidden;">
        <tr><td style="background: linear-gradient(135deg, #3b82f6 0%, #8b5cf6 100%); padding: 30px; text-align: center;">
          <h1 style="margin: 0; color: #ffffff; font-size: 28px; font-weight: 600;">${COMPANY_NAME}</h1>
        </td></tr>
        <tr><td style="padding: 40px 30px;">
          <h2 style="margin: 0 0 20px; color: #f1f5f9; font-size: 20px; font-weight: 600;">You're invited to help run ${safeAccount}</h2>
          <p style="margin: 0 0 20px; color: #cbd5e1; line-height: 1.6; font-size: 16px;">
            ${safeInviter} added you to <strong style="color: #f1f5f9;">${safeAccount}</strong> on ${COMPANY_NAME} as ${roleName}.
            ${roleCan}
          </p>
          <table width="100%" cellpadding="0" cellspacing="0" style="margin: 30px 0;"><tr><td align="center">
            <a href="${inviteUrl}" style="display: inline-block; background: linear-gradient(135deg, #3b82f6 0%, #8b5cf6 100%); color: #ffffff; padding: 14px 32px; text-decoration: none; border-radius: 6px; font-weight: 600; font-size: 16px;">Set your password</a>
          </td></tr></table>
          <p style="margin: 20px 0; color: #94a3b8; font-size: 14px; line-height: 1.6;">This link works for <strong style="color: #f1f5f9;">7 days</strong>. After you set a password, sign in at fieldview.live/owners/login with this email.</p>
          <p style="margin: 20px 0; color: #94a3b8; font-size: 14px; line-height: 1.6;">Or copy and paste this URL into your browser:</p>
          <p style="margin: 0 0 20px; padding: 12px; background-color: #0f172a; border-radius: 4px; word-break: break-all; font-size: 13px; color: #94a3b8; font-family: monospace;">${inviteUrl}</p>
          <div style="border-top: 1px solid #334155; padding-top: 20px; margin-top: 30px;">
            <p style="margin: 0; color: #64748b; font-size: 13px; line-height: 1.6;">If you weren't expecting this, you can ignore this email. Nothing happens unless you set a password.</p>
          </div>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>
    `.trim();

    const text = `
You're invited to help run ${accountName}

${invitedBy} added you to ${accountName} on ${COMPANY_NAME} as ${roleName}.
${roleCan}

Set your password to accept (the link works for 7 days):

${inviteUrl}

After that, sign in at ${BASE_URL}/owners/login with this email.

If you weren't expecting this, you can ignore this email. Nothing happens unless you set a password.
    `.trim();

    const emailProvider = getEmailProvider();
    try {
      await emailProvider.sendEmail({
        to,
        from: FROM_EMAIL,
        subject: `You're invited to help run ${accountName} on ${COMPANY_NAME}`,
        html,
        text,
      });
      logger.info(`Co-owner invitation email sent to ${to}`);
    } catch (error) {
      logger.error({ error }, 'Failed to send co-owner invitation email');
      throw error;
    }
  }

  /**
   * Send owner magic-link sign-in email. Token lives in the URL fragment.
   */
  async sendOwnerSignInLinkEmail(params: { to: string; token: string }): Promise<void> {
    const { to, token } = params;
    const signInUrl = `${BASE_URL}/owners/magic-link#token=${token}`;
    const expiryMinutes = 15;

    const html = this.buildOwnerSignInLinkHtml({ signInUrl, expiryMinutes });
    const text = this.buildOwnerSignInLinkText({ signInUrl, expiryMinutes });
    const emailProvider = getEmailProvider();

    try {
      await emailProvider.sendEmail({
        to,
        from: FROM_EMAIL,
        subject: 'Sign in to FieldView',
        html,
        text,
      });
      logger.info('Owner sign-in link email sent');
    } catch (error) {
      logger.error({ error }, 'Failed to send owner sign-in link email');
      throw error;
    }
  }

  /**
   * Send viewer access refresh email
   */
  async sendViewerRefreshEmail(params: {
    to: string;
    token: string;
    firstName?: string;
    streamTitle?: string;
  }): Promise<void> {
    const { to, token, firstName, streamTitle } = params;

    const refreshUrl = `${BASE_URL}/verify-access?token=${token}`;

    const html = this.buildViewerRefreshHtml({
      refreshUrl,
      firstName,
      streamTitle,
    });

    const text = this.buildViewerRefreshText({
      refreshUrl,
      firstName,
      streamTitle,
    });

    const emailProvider = getEmailProvider();

    try {
      await emailProvider.sendEmail({
        to,
        from: FROM_EMAIL,
        subject: streamTitle 
          ? `Continue watching: ${streamTitle}`
          : 'Continue watching your stream',
        html,
        text,
      });

      logger.info(`Viewer refresh email sent to ${to}`);
    } catch (error) {
      logger.error({ error }, 'Failed to send viewer refresh email');
      throw error;
    }
  }

  // ============================================
  // HTML TEMPLATES
  // ============================================

  private buildPasswordResetHtml(params: {
    resetUrl: string;
    expiryMinutes: number;
    userType: string;
    firstName?: string;
  }): string {
    const { resetUrl, expiryMinutes, userType, firstName } = params;
    const greeting = firstName ? `Hi ${firstName}` : 'Hello';
    const isAdmin = userType === 'admin_account';

    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Password Reset</title>
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #0f172a; color: #e2e8f0;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #0f172a;">
    <tr>
      <td align="center" style="padding: 40px 20px;">
        <table width="600" cellpadding="0" cellspacing="0" style="background-color: #1e293b; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.3);">
          <!-- Header -->
          <tr>
            <td style="background: linear-gradient(135deg, #3b82f6 0%, #8b5cf6 100%); padding: 30px; text-align: center;">
              <h1 style="margin: 0; color: #ffffff; font-size: 28px; font-weight: 600;">
                ${isAdmin ? '🔒 ' : ''}${COMPANY_NAME}
              </h1>
            </td>
          </tr>
          
          <!-- Body -->
          <td style="padding: 40px 30px;">
            <h2 style="margin: 0 0 20px; color: #f1f5f9; font-size: 20px; font-weight: 600;">
              ${greeting},
            </h2>
            
            <p style="margin: 0 0 20px; color: #cbd5e1; line-height: 1.6; font-size: 16px;">
              We received a request to reset the password for your ${isAdmin ? 'admin ' : ''}FieldView account.
            </p>
            
            ${isAdmin ? `
            <div style="background-color: #ef4444; border-left: 4px solid #dc2626; padding: 15px; margin: 20px 0; border-radius: 4px;">
              <p style="margin: 0; color: #ffffff; font-size: 14px;">
                <strong>⚠️  IMPORTANT:</strong> After resetting your password, you will need to re-setup MFA (2FA).
              </p>
            </div>
            ` : ''}
            
            <table width="100%" cellpadding="0" cellspacing="0" style="margin: 30px 0;">
              <tr>
                <td align="center">
                  <a href="${resetUrl}" style="display: inline-block; background: linear-gradient(135deg, #3b82f6 0%, #8b5cf6 100%); color: #ffffff; padding: 14px 32px; text-decoration: none; border-radius: 6px; font-weight: 600; font-size: 16px; box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2);">
                    Reset Password
                  </a>
                </td>
              </tr>
            </table>
            
            <p style="margin: 20px 0; color: #94a3b8; font-size: 14px; line-height: 1.6;">
              This link expires in <strong style="color: #f1f5f9;">${expiryMinutes} minutes</strong>.
            </p>
            
            <p style="margin: 20px 0; color: #94a3b8; font-size: 14px; line-height: 1.6;">
              Or copy and paste this URL into your browser:
            </p>
            
            <p style="margin: 0 0 20px; padding: 12px; background-color: #0f172a; border-radius: 4px; word-break: break-all; font-size: 13px; color: #94a3b8; font-family: monospace;">
              ${resetUrl}
            </p>
            
            <div style="border-top: 1px solid #334155; padding-top: 20px; margin-top: 30px;">
              <p style="margin: 0; color: #64748b; font-size: 13px; line-height: 1.6;">
                If you didn't request this password reset, you can safely ignore this email. Your password will not be changed.
              </p>
            </div>
          </td>
          
          <!-- Footer -->
          <tr>
            <td style="background-color: #0f172a; padding: 20px 30px; text-align: center;">
              <p style="margin: 0; color: #64748b; font-size: 12px;">
                © ${new Date().getFullYear()} ${COMPANY_NAME} • Live Sports Streaming
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
    `.trim();
  }

  private buildViewerRefreshHtml(params: {
    refreshUrl: string;
    firstName?: string;
    streamTitle?: string;
  }): string {
    const { refreshUrl, firstName, streamTitle } = params;
    const greeting = firstName ? `Hi ${firstName}` : 'Hello';

    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Continue Watching</title>
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #0f172a; color: #e2e8f0;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #0f172a;">
    <tr>
      <td align="center" style="padding: 40px 20px;">
        <table width="600" cellpadding="0" cellspacing="0" style="background-color: #1e293b; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.3);">
          <!-- Header -->
          <tr>
            <td style="background: linear-gradient(135deg, #3b82f6 0%, #8b5cf6 100%); padding: 30px; text-align: center;">
              <h1 style="margin: 0; color: #ffffff; font-size: 28px; font-weight: 600;">
                🎬 ${COMPANY_NAME}
              </h1>
            </td>
          </tr>
          
          <!-- Body -->
          <tr>
            <td style="padding: 40px 30px;">
              <h2 style="margin: 0 0 20px; color: #f1f5f9; font-size: 20px; font-weight: 600;">
                ${greeting},
              </h2>
              
              ${streamTitle ? `
              <p style="margin: 0 0 20px; color: #cbd5e1; line-height: 1.6; font-size: 16px;">
                Your viewing session for <strong style="color: #f1f5f9;">"${streamTitle}"</strong> has expired.
              </p>
              ` : `
              <p style="margin: 0 0 20px; color: #cbd5e1; line-height: 1.6; font-size: 16px;">
                Your viewing session has expired.
              </p>
              `}
              
              <p style="margin: 0 0 20px; color: #cbd5e1; line-height: 1.6; font-size: 16px;">
                Click below to continue watching:
              </p>
              
              <table width="100%" cellpadding="0" cellspacing="0" style="margin: 30px 0;">
                <tr>
                  <td align="center">
                    <a href="${refreshUrl}" style="display: inline-block; background: linear-gradient(135deg, #3b82f6 0%, #8b5cf6 100%); color: #ffffff; padding: 14px 32px; text-decoration: none; border-radius: 6px; font-weight: 600; font-size: 16px; box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2);">
                      Continue Watching
                    </a>
                  </td>
                </tr>
              </table>
              
              <p style="margin: 20px 0; color: #94a3b8; font-size: 14px; line-height: 1.6;">
                This link expires in <strong style="color: #f1f5f9;">15 minutes</strong>.
              </p>
              
              <p style="margin: 20px 0; color: #94a3b8; font-size: 14px; line-height: 1.6;">
                Or copy and paste this URL into your browser:
              </p>
              
              <p style="margin: 0 0 20px; padding: 12px; background-color: #0f172a; border-radius: 4px; word-break: break-all; font-size: 13px; color: #94a3b8; font-family: monospace;">
                ${refreshUrl}
              </p>
              
              <div style="border-top: 1px solid #334155; padding-top: 20px; margin-top: 30px;">
                <p style="margin: 0; color: #64748b; font-size: 13px; line-height: 1.6;">
                  If you didn't request this, you can safely ignore this email. Your access will not be changed.
                </p>
              </div>
            </td>
          </tr>
          
          <!-- Footer -->
          <tr>
            <td style="background-color: #0f172a; padding: 20px 30px; text-align: center;">
              <p style="margin: 0; color: #64748b; font-size: 12px;">
                © ${new Date().getFullYear()} ${COMPANY_NAME} • Live Sports Streaming
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
    `.trim();
  }

  private buildOwnerSignInLinkHtml(params: { signInUrl: string; expiryMinutes: number }): string {
    const { signInUrl, expiryMinutes } = params;
    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Sign in to FieldView</title>
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #0f172a; color: #e2e8f0;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #0f172a;">
    <tr>
      <td align="center" style="padding: 40px 20px;">
        <table width="600" cellpadding="0" cellspacing="0" style="background-color: #1e293b; border-radius: 8px; overflow: hidden;">
          <tr>
            <td style="background: linear-gradient(135deg, #3b82f6 0%, #8b5cf6 100%); padding: 30px; text-align: center;">
              <h1 style="margin: 0; color: #ffffff; font-size: 28px; font-weight: 600;">${COMPANY_NAME}</h1>
            </td>
          </tr>
          <tr>
            <td style="padding: 40px 30px;">
              <h2 style="margin: 0 0 20px; color: #f1f5f9; font-size: 20px; font-weight: 600;">Hello,</h2>
              <p style="margin: 0 0 20px; color: #cbd5e1; line-height: 1.6; font-size: 16px;">
                Use this link to sign in to your FieldView owner account. It works once and expires in ${expiryMinutes} minutes.
              </p>
              <table width="100%" cellpadding="0" cellspacing="0" style="margin: 30px 0;">
                <tr>
                  <td align="center">
                    <a href="${signInUrl}" style="display: inline-block; background: linear-gradient(135deg, #3b82f6 0%, #8b5cf6 100%); color: #ffffff; padding: 14px 32px; text-decoration: none; border-radius: 6px; font-weight: 600; font-size: 16px;">
                      Sign in
                    </a>
                  </td>
                </tr>
              </table>
              <p style="margin: 20px 0; color: #94a3b8; font-size: 14px; line-height: 1.6;">
                Or copy and paste this URL into your browser:
              </p>
              <p style="margin: 0 0 20px; padding: 12px; background-color: #0f172a; border-radius: 4px; word-break: break-all; font-size: 13px; color: #94a3b8; font-family: monospace;">
                ${signInUrl}
              </p>
              <p style="margin: 20px 0 0; color: #94a3b8; font-size: 14px; line-height: 1.6;">
                If you did not ask for this, you can ignore this email.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding: 20px 30px; background-color: #0f172a; text-align: center;">
              <p style="margin: 0; color: #64748b; font-size: 12px;">
                © ${new Date().getFullYear()} ${COMPANY_NAME}
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
    `.trim();
  }

  // ============================================
  // PLAIN TEXT TEMPLATES
  // ============================================

  private buildPasswordResetText(params: {
    resetUrl: string;
    expiryMinutes: number;
    userType: string;
    firstName?: string;
  }): string {
    const { resetUrl, expiryMinutes, userType, firstName } = params;
    const greeting = firstName ? `Hi ${firstName}` : 'Hello';
    const isAdmin = userType === 'admin_account';

    return `
${greeting},

We received a request to reset the password for your ${isAdmin ? 'admin ' : ''}FieldView account.

${isAdmin ? '⚠️  IMPORTANT: After resetting your password, you will need to re-setup MFA (2FA).\n\n' : ''}Click the link below to reset your password:

${resetUrl}

This link expires in ${expiryMinutes} minutes.

If you didn't request this password reset, you can safely ignore this email. Your password will not be changed.

---
© ${new Date().getFullYear()} ${COMPANY_NAME} • Live Sports Streaming
    `.trim();
  }

  private buildOwnerSignInLinkText(params: { signInUrl: string; expiryMinutes: number }): string {
    const { signInUrl, expiryMinutes } = params;
    return `
Hello,

Use this link to sign in to your FieldView owner account. It works once and expires in ${expiryMinutes} minutes.

${signInUrl}

If you did not ask for this, you can ignore this email.

---
© ${new Date().getFullYear()} ${COMPANY_NAME} • Live Sports Streaming
    `.trim();
  }

  private buildViewerRefreshText(params: {
    refreshUrl: string;
    firstName?: string;
    streamTitle?: string;
  }): string {
    const { refreshUrl, firstName, streamTitle } = params;
    const greeting = firstName ? `Hi ${firstName}` : 'Hello';

    return `
${greeting},

${streamTitle ? `Your viewing session for "${streamTitle}" has expired.` : 'Your viewing session has expired.'}

Click the link below to continue watching:

${refreshUrl}

This link expires in 15 minutes.

If you didn't request this, you can safely ignore this email. Your access will not be changed.

---
© ${new Date().getFullYear()} ${COMPANY_NAME} • Live Sports Streaming
    `.trim();
  }
}

// Export singleton instance
export const authEmailService = new AuthEmailService();

