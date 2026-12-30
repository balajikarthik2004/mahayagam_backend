import { reportError, sendEmail } from 'node-server-engine';
import type { SponsorEnquiry } from 'db';

/**
 * Tells the event team about a new sponsor enquiry by email.
 *
 * Off until SPONSOR_NOTIFY_EMAIL and a mail server (SMTP_HOST, or Microsoft
 * Graph) are set. The enquiry is already saved when this runs, so a failure is
 * reported and nothing else.
 */
export async function emailSponsorEnquiry(
  enquiry: SponsorEnquiry
): Promise<void> {
  const to = process.env.SPONSOR_NOTIFY_EMAIL?.trim();
  if (!to || !(process.env.SMTP_HOST || process.env.GRAPH_TENANT_ID)) return;
  try {
    const result = await sendEmail({
      to,
      from: process.env.MAIL_FROM || process.env.SMTP_USER || to,
      replyTo: enquiry.email,
      subject: `Sponsor enquiry: ${enquiry.tier}`,
      text: [
        `${enquiry.brand} asked for the sponsor details.`,
        '',
        `Option: ${enquiry.tier}`,
        `Email: ${enquiry.email}`
      ].join('\n')
    });
    if (result.status === 'failed') {
      reportError(new Error(`Sponsor email not sent: ${result.error}`));
    }
  } catch (error) {
    reportError(error);
  }
}
