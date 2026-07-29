'use server';

import { z } from 'zod';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { postToSheet } from '@/lib/sheet';
import { sendEmail } from '@/lib/email';
import { SPECIALIZATIONS, KENYAN_CITIES } from '@/lib/types';

const LeadSchema = z.object({
  client_name: z.string().min(2).max(120),
  client_email: z.string().email(),
  client_phone: z.string().max(20).optional().or(z.literal('')),
  service_needed: z.enum(SPECIALIZATIONS as [string, ...string[]]),
  location: z.enum(KENYAN_CITIES as unknown as [string, ...string[]]),
  town: z.string().max(80).optional().or(z.literal('')),
  message: z.string().max(2000).optional().or(z.literal('')),
});

export type MatchState =
  | { status: 'idle' }
  | { status: 'error'; message: string }
  | { status: 'success'; matched: number };

/**
 * Lead-routing engine.
 *
 *  1. Validate the submission.
 *  2. Insert the lead using the request-scoped client (RLS allows public
 *     INSERT, blocks public SELECT — the pool is never exposed).
 *  3. Call `route_lead` with the SERVICE client. The SECURITY DEFINER function
 *     selects up to 3 active-premium profiles matching service + location and
 *     links them in `lead_recipients` — it does NOT broadcast site-wide.
 *  4. Fan out notifications (email/SMS) to those recipients only.
 */
export async function submitLead(
  _prev: MatchState,
  formData: FormData,
): Promise<MatchState> {
  const parsed = LeadSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { status: 'error', message: 'Please check the form and try again.' };
  }
  const lead = parsed.data;

  // Mirror every lead into the capture sheet (reliable + email alert),
  // independent of the Supabase routing below.
  await postToSheet({
    formType: 'lead',
    client_name: lead.client_name,
    client_email: lead.client_email,
    client_phone: lead.client_phone || '',
    service_needed: lead.service_needed,
    location: lead.location,
    town: lead.town || '',
    message: lead.message || '',
  });

  const supabase = await createClient();
  const { data: inserted, error: insertError } = await supabase
    .from('leads')
    .insert({
      client_name: lead.client_name,
      client_email: lead.client_email,
      client_phone: lead.client_phone || null,
      service_needed: lead.service_needed,
      location: lead.location,
      town: lead.town || null,
      message: lead.message || null,
    })
    .select('id')
    .single();

  if (insertError || !inserted) {
    return { status: 'error', message: 'Could not submit your request.' };
  }

  // Route with elevated privileges (RLS-bypassing) but tightly scoped.
  const service = createServiceClient();
  const { data: recipients, error: routeError } = await service.rpc(
    'route_lead',
    { p_lead_id: inserted.id },
  );

  if (routeError) {
    // Lead is saved; routing can be retried by a cron. Surface a soft success.
    return { status: 'success', matched: 0 };
  }

  await notifyRecipients(inserted.id, recipients ?? [], {
    service_needed: lead.service_needed,
    location: lead.location,
  });

  return { status: 'success', matched: (recipients ?? []).length };
}

/**
 * Emails each matched professional that an enquiry is waiting. Recipients come
 * straight from `route_lead`, so the protected lead pool is never re-queried.
 *
 * The email deliberately carries NO client contact details — it says an
 * enquiry exists and links to the dashboard. Contact data stays behind the
 * claim step, which is the whole point of the routing engine.
 *
 * SMS via Africa's Talking is still to come; email is the reliable channel
 * until a sender ID is registered.
 */
async function notifyRecipients(
  leadId: string,
  recipients: { profile_id: string }[],
  lead: { service_needed: string; location: string },
): Promise<void> {
  if (recipients.length === 0) return;

  try {
    const service = createServiceClient();
    const { data: profiles } = await service
      .from('profiles')
      .select('id, full_name, email')
      .in(
        'id',
        recipients.map((r) => r.profile_id),
      );

    for (const p of (profiles ?? []) as {
      id: string;
      full_name: string;
      email: string | null;
    }[]) {
      if (!p.email) continue;
      void sendEmail(p.email, 'leadRouted', {
        name: p.full_name,
        service: lead.service_needed,
        location: lead.location,
        dashboardUrl: `${process.env.NEXT_PUBLIC_SITE_URL}/dashboard/leads`,
      });
    }
  } catch (err) {
    console.error(`[match] notifying recipients for lead ${leadId} failed`, err);
  }

  console.info(`Routed lead ${leadId} to ${recipients.length} premium profiles`);
}
