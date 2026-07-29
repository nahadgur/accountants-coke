import 'server-only';
import { Resend } from 'resend';
import { templates, type TemplateName, type TemplateData } from './templates';

/**
 * Transactional email via Resend.
 *
 * Lazily instantiated so a missing RESEND_API_KEY never crashes a build or a
 * cold start — the send is logged and skipped instead. That keeps local dev and
 * preview deploys working without keys, and means a mail outage can never take
 * down a Server Action that merely wanted to notify someone.
 *
 * Sending is FIRE-AND-FORGET by design. Callers should not await delivery
 * before returning success to the user: a claim, an application or a lead is
 * already durably written by the time we get here, and an SMTP hiccup must not
 * surface as "your application failed".
 */

let client: Resend | null = null;

function getResend(): Resend {
  if (!client) client = new Resend(process.env.RESEND_API_KEY);
  return client;
}

const FROM = process.env.FROM_EMAIL || 'Accountants.co.ke <noreply@accountants.co.ke>';

/** Inbox for admin-facing alerts (new claims). */
export const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'neal@evokeseo.co.uk';

export async function sendEmail<T extends TemplateName>(
  to: string,
  template: T,
  data: TemplateData<T>,
): Promise<boolean> {
  if (!process.env.RESEND_API_KEY) {
    console.log(`[email] skipped (no RESEND_API_KEY): ${template} -> ${to}`);
    return false;
  }

  try {
    // The cast is needed because TS cannot narrow the union of template
    // signatures from the generic parameter alone.
    const render = templates[template] as (d: TemplateData<T>) => {
      subject: string;
      html: string;
    };
    const { subject, html } = render(data);

    const { error } = await getResend().emails.send({ from: FROM, to, subject, html });
    if (error) {
      console.error(`[email] send failed: ${template} -> ${to}`, error);
      return false;
    }
    return true;
  } catch (err) {
    console.error(`[email] threw: ${template} -> ${to}`, err);
    return false;
  }
}

export { templates };
export type { TemplateName };
