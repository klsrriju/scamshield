import nodemailer from 'nodemailer';

export interface EmailSendOutcome {
  status: 'sent' | 'unavailable' | 'error';
  note: string;
}

export function getAdminAlertRecipients(): string[] {
  const raw = process.env.ADMIN_EMAIL || 'krijutom3@gmail.com';
  return raw
    .split(',')
    .map((e) => e.trim())
    .filter((e) => e.includes('@'));
}

export function isSmtpConfigured(): boolean {
  return Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim(),
  );
}

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface DuplicateAlertEmailPayload {
  alertId: number;
  isDemo: boolean;
  sourceReportId: number;
  sourceTitle: string;
  matchedReportId: number;
  matchedTitle: string;
  category: string;
  matchType: string;
  similarityScore: number;
  maskedIdentifiers: string[];
  appUrl?: string;
}

export function buildDuplicateAlertEmailContent(payload: DuplicateAlertEmailPayload): {
  subject: string;
  text: string;
  html: string;
} {
  const scopeLabel = payload.isDemo ? '[DEMO - FICTIONAL] ' : '';
  const matchLabel = payload.matchType.replace(/_/g, ' ');
  const overlapPct = Math.round(payload.similarityScore * 100);
  const reviewUrl = payload.appUrl?.trim() || process.env.APP_URL?.trim() || 'http://localhost:3000';
  const maskedList = payload.maskedIdentifiers.length
    ? payload.maskedIdentifiers.join(', ')
    : 'None listed';

  const subject = `${scopeLabel}ScamShield Review Request: Duplicate/Repeat Match (#${payload.sourceReportId} ↔ #${payload.matchedReportId})`;

  const text = [
    `${scopeLabel}ScamShield detected a ${matchLabel} between two reports.`,
    '',
    `New report: #${payload.sourceReportId} — ${payload.sourceTitle}`,
    `Matched report: #${payload.matchedReportId} — ${payload.matchedTitle}`,
    `Category: ${payload.category}`,
    `Text overlap (supporting evidence only): ${overlapPct}%`,
    `Masked identifiers: ${maskedList}`,
    '',
    'Action requested:',
    'Please open the ScamShield Moderation console (Alerts & Feedback tab) to review this match, add feedback, and record your assessment:',
    '- Likely safe / false positive',
    '- Likely scam / corroborated pattern',
    '- Needs more evidence / review',
    '',
    `Review console: ${reviewUrl}`,
    '',
    'Note: Community submissions are allegations, not proof of criminality. This email contains masked identifiers only.',
  ].join('\n');

  const html = `
    <div style="font-family: system-ui, -apple-system, sans-serif; color: #0f172a; line-height: 1.5; max-width: 600px;">
      <h2 style="margin: 0 0 12px;">${escapeHtml(scopeLabel)}ScamShield Duplicate Review Request</h2>
      <p style="margin: 0 0 16px;">A <strong>${escapeHtml(matchLabel)}</strong> was detected between two submitted reports. Please review the details and submit feedback on whether the reported caller, identifier, or message appears <strong>likely safe</strong> or <strong>likely scam</strong>.</p>
      <table style="width: 100%; border-collapse: collapse; margin-bottom: 16px; font-size: 14px;">
        <tr><td style="padding: 6px 0; color: #475569; width: 170px;">Alert ID</td><td style="padding: 6px 0;">#${payload.alertId}</td></tr>
        <tr><td style="padding: 6px 0; color: #475569;">New report</td><td style="padding: 6px 0;">#${payload.sourceReportId} — ${escapeHtml(payload.sourceTitle)}</td></tr>
        <tr><td style="padding: 6px 0; color: #475569;">Matched report</td><td style="padding: 6px 0;">#${payload.matchedReportId} — ${escapeHtml(payload.matchedTitle)}</td></tr>
        <tr><td style="padding: 6px 0; color: #475569;">Category</td><td style="padding: 6px 0;">${escapeHtml(payload.category)}</td></tr>
        <tr><td style="padding: 6px 0; color: #475569;">Supporting overlap</td><td style="padding: 6px 0;">${overlapPct}%</td></tr>
        <tr><td style="padding: 6px 0; color: #475569;">Masked identifiers</td><td style="padding: 6px 0; font-family: monospace;">${escapeHtml(maskedList)}</td></tr>
      </table>
      <p style="margin: 0 0 12px;">Open ScamShield &rarr; <strong>Moderation</strong> &rarr; <strong>Alerts &amp; Feedback</strong> to record your feedback (Likely safe / Likely scam / Needs more review).</p>
      <p style="margin: 0 0 18px;"><a href="${escapeHtml(reviewUrl)}" style="color: #2563eb;">Open ScamShield Moderation Console</a></p>
      <p style="font-size: 12px; color: #64748b;">Notice: Community submissions do not prove criminal intent. Raw personal identifiers are masked in email notifications.</p>
    </div>
  `.trim();

  return { subject, text, html };
}

/**
 * Sends a duplicate/overlap review request email to configured ADMIN_EMAIL via SMTP.
 * Honestly distinguishes: sent | unavailable (SMTP not configured) | error (transport failure).
 */
export async function sendDuplicateAdminAlertEmail(
  payload: DuplicateAlertEmailPayload,
): Promise<EmailSendOutcome> {
  const recipients = getAdminAlertRecipients();
  if (recipients.length === 0) {
    return {
      status: 'unavailable',
      note: 'No valid ADMIN_EMAIL recipient is configured.',
    };
  }

  if (!isSmtpConfigured()) {
    return {
      status: 'unavailable',
      note: 'SMTP credentials (SMTP_HOST, SMTP_USER, SMTP_PASS) are not configured on the server. Alert queued inside the Admin Moderation console.',
    };
  }

  const port = Number(process.env.SMTP_PORT || 587);
  const secure = process.env.SMTP_SECURE === 'true' || port === 465;
  const from = process.env.SMTP_FROM?.trim() || process.env.SMTP_USER!.trim();
  const { subject, text, html } = buildDuplicateAlertEmailContent(payload);

  try {
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST!.trim(),
      port,
      secure,
      auth: {
        user: process.env.SMTP_USER!.trim(),
        pass: process.env.SMTP_PASS!.trim(),
      },
      connectionTimeout: 10000,
    });

    await transporter.sendMail({
      from,
      to: recipients.join(', '),
      subject,
      text,
      html,
    });

    return {
      status: 'sent',
      note: `Email delivered via SMTP to ${recipients.join(', ')}.`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'SMTP transport error';
    console.warn('[Mailer] Failed to send admin duplicate alert email:', msg);
    return {
      status: 'error',
      note: `Email delivery failed: ${msg.slice(0, 200)}. Alert remains queued in Admin Moderation.`,
    };
  }
}
