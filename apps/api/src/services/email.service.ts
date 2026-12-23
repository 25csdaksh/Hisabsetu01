import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

export interface EmailSendResult {
  sent: boolean;
  providerMessageId?: string;
  error?: string;
}

export interface SendEmailPayload {
  toEmail: string;
  toName?: string;
  subject: string;
  htmlContent: string;
  textContent: string;
}

function wrapBrandedHtml(title: string, bodyHtml: string): string {
  return `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#FAFAF9;font-family:'Plus Jakarta Sans',Arial,sans-serif;color:#111827;">
    <div style="max-width:560px;margin:32px auto;background:#FFFFFF;border-radius:16px;border:1px solid #E5E7EB;overflow:hidden;">
      <div style="background:#065F46;padding:24px 32px;color:#FFFFFF;">
        <h1 style="margin:0;font-size:22px;font-weight:700;">HisabSetu</h1>
        <p style="margin:4px 0 0;font-size:13px;color:#D1FAE5;">Your Money. Your Hisab. Your Control.</p>
      </div>
      <div style="padding:32px;">
        <h2 style="margin:0 0 16px;font-size:18px;color:#111827;">${title}</h2>
        ${bodyHtml}
      </div>
      <div style="padding:16px 32px;background:#F9FAFB;border-top:1px solid #E5E7EB;font-size:12px;color:#6B7280;">
        This is an automated security/account email from HisabSetu. Please do not share OTPs or reset links with anyone.
      </div>
    </div>
  </body>
</html>`;
}

export const emailService = {
  async sendEmail(payload: SendEmailPayload): Promise<EmailSendResult> {
    if (!env.BREVO_API_KEY) {
      logger.warn(
        { toEmail: payload.toEmail, subject: payload.subject },
        'BREVO_API_KEY is not configured; email delivery skipped'
      );
      return { sent: false, error: 'BREVO_API_KEY not configured' };
    }

    try {
      const response = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': env.BREVO_API_KEY,
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: JSON.stringify({
          sender: {
            email: env.BREVO_SENDER_EMAIL,
            name: env.BREVO_SENDER_NAME,
          },
          to: [{ email: payload.toEmail, name: payload.toName ?? payload.toEmail }],
          subject: payload.subject,
          htmlContent: payload.htmlContent,
          textContent: payload.textContent,
        }),
      });

      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        logger.error(
          { status: response.status, subject: payload.subject },
          'Brevo email delivery failed'
        );
        return { sent: false, error: `Brevo HTTP ${response.status}: ${errBody}` };
      }

      const data = (await response.json()) as { messageId?: string };
      return { sent: true, providerMessageId: data.messageId };
    } catch (err) {
      logger.error(
        { err: err instanceof Error ? err.message : 'Unknown error', subject: payload.subject },
        'Brevo email request error'
      );
      return { sent: false, error: err instanceof Error ? err.message : 'Network error' };
    }
  },

  async sendVerificationOtp(params: {
    toEmail: string;
    fullName: string;
    otp: string;
    expiryMinutes: number;
  }): Promise<EmailSendResult> {
    const htmlContent = wrapBrandedHtml(
      'Verify Your Email Address',
      `<p style="margin:0 0 16px;line-height:1.6;">Hi ${params.fullName},</p>
       <p style="margin:0 0 16px;line-height:1.6;">Use the 6-digit verification code below to verify your HisabSetu account. This code expires in <strong>${params.expiryMinutes} minutes</strong>.</p>
       <div style="margin:24px 0;padding:16px;background:#D1FAE5;border-radius:12px;text-align:center;font-size:28px;font-weight:700;letter-spacing:8px;color:#065F46;">
         ${params.otp}
       </div>
       <p style="margin:0;font-size:13px;color:#6B7280;">If you did not create a HisabSetu account, you can safely ignore this email.</p>`
    );

    const textContent = `Hi ${params.fullName},\n\nYour HisabSetu verification code is: ${params.otp}\nThis code expires in ${params.expiryMinutes} minutes.\n`;

    return this.sendEmail({
      toEmail: params.toEmail,
      toName: params.fullName,
      subject: 'HisabSetu — Verify your email address',
      htmlContent,
      textContent,
    });
  },

  async sendWelcomeEmail(params: { toEmail: string; fullName: string }): Promise<EmailSendResult> {
    const htmlContent = wrapBrandedHtml(
      'Welcome to HisabSetu',
      `<p style="margin:0 0 16px;line-height:1.6;">Hi ${params.fullName},</p>
       <p style="margin:0 0 16px;line-height:1.6;">Your email has been verified and your HisabSetu account is now active. Start tracking your expenses, managing wallets, and splitting group bills with clarity.</p>`
    );

    return this.sendEmail({
      toEmail: params.toEmail,
      toName: params.fullName,
      subject: 'Welcome to HisabSetu!',
      htmlContent,
      textContent: `Hi ${params.fullName},\n\nWelcome to HisabSetu! Your email is verified and your account is active.`,
    });
  },

  async sendPasswordResetEmail(params: {
    toEmail: string;
    fullName: string;
    resetUrl: string;
    expiryMinutes: number;
  }): Promise<EmailSendResult> {
    const htmlContent = wrapBrandedHtml(
      'Reset Your Password',
      `<p style="margin:0 0 16px;line-height:1.6;">Hi ${params.fullName},</p>
       <p style="margin:0 0 16px;line-height:1.6;">We received a request to reset your HisabSetu password. Click the button below within <strong>${params.expiryMinutes} minutes</strong>:</p>
       <p style="margin:24px 0;"><a href="${params.resetUrl}" style="display:inline-block;padding:12px 24px;background:#065F46;color:#FFFFFF;text-decoration:none;border-radius:8px;font-weight:600;">Reset Password</a></p>
       <p style="margin:0;font-size:13px;color:#6B7280;">If you did not request a password reset, please ignore this email.</p>`
    );

    return this.sendEmail({
      toEmail: params.toEmail,
      toName: params.fullName,
      subject: 'HisabSetu — Password Reset Request',
      htmlContent,
      textContent: `Hi ${params.fullName},\n\nReset your HisabSetu password using this link (expires in ${params.expiryMinutes} minutes): ${params.resetUrl}\n`,
    });
  },

  async sendPasswordChangedNotification(params: {
    toEmail: string;
    fullName: string;
  }): Promise<EmailSendResult> {
    const htmlContent = wrapBrandedHtml(
      'Password Changed Successfully',
      `<p style="margin:0 0 16px;line-height:1.6;">Hi ${params.fullName},</p>
       <p style="margin:0 0 16px;line-height:1.6;">Your HisabSetu password was recently changed and all existing sessions were signed out for your security.</p>`
    );

    return this.sendEmail({
      toEmail: params.toEmail,
      toName: params.fullName,
      subject: 'HisabSetu — Password Changed',
      htmlContent,
      textContent: `Hi ${params.fullName},\n\nYour HisabSetu password was changed and existing sessions were signed out.`,
    });
  },

  async sendNewLoginNotification(params: {
    toEmail: string;
    fullName: string;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<EmailSendResult> {
    const htmlContent = wrapBrandedHtml(
      'New Sign-In Detected',
      `<p style="margin:0 0 16px;line-height:1.6;">Hi ${params.fullName},</p>
       <p style="margin:0 0 12px;line-height:1.6;">A new sign-in to your HisabSetu account was recorded:</p>
       <ul style="margin:0 0 16px;padding-left:20px;color:#374151;font-size:14px;">
         <li>IP Address: ${params.ipAddress ?? 'Unknown'}</li>
         <li>Device: ${params.userAgent ?? 'Unknown'}</li>
       </ul>`
    );

    return this.sendEmail({
      toEmail: params.toEmail,
      toName: params.fullName,
      subject: 'HisabSetu — New Sign-In Notification',
      htmlContent,
      textContent: `Hi ${params.fullName},\n\nA new sign-in to your HisabSetu account occurred from IP: ${params.ipAddress ?? 'Unknown'}.`,
    });
  },

  async sendGroupInvitationEmail(params: {
    toEmail: string;
    groupName: string;
    inviterName: string;
    inviteUrl: string;
    expiryHours: number;
  }): Promise<EmailSendResult> {
    const htmlContent = wrapBrandedHtml(
      `Invitation to join "${params.groupName}"`,
      `<p style="margin:0 0 16px;line-height:1.6;"><strong>${params.inviterName}</strong> invited you to collaborate on shared expenses in <strong>${params.groupName}</strong> on HisabSetu.</p>
       <p style="margin:24px 0;"><a href="${params.inviteUrl}" style="display:inline-block;padding:12px 24px;background:#065F46;color:#FFFFFF;text-decoration:none;border-radius:8px;font-weight:600;">View Invitation</a></p>
       <p style="margin:0;font-size:13px;color:#6B7280;">This invitation expires in ${params.expiryHours} hours.</p>`
    );

    return this.sendEmail({
      toEmail: params.toEmail,
      subject: `HisabSetu — You're invited to ${params.groupName}`,
      htmlContent,
      textContent: `${params.inviterName} invited you to join "${params.groupName}" on HisabSetu. Open: ${params.inviteUrl}`,
    });
  },
};
