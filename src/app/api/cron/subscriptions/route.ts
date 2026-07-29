import { NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase/server';
import { sendEmail } from '@/lib/email';
import { PREMIUM_PLAN, formatDate, daysUntil } from '@/lib/pricing';

/**
 * Nightly subscription sweep.
 *
 * Without this the introductory free period never actually ends: the
 * `sync_profile_from_subscription` trigger only fires when a `subscriptions`
 * row is written, so an active row with a past `current_period_end` leaves the
 * profile premium indefinitely.
 *
 * Two jobs, in order:
 *   1. Warn trials ending inside the notice window (once each — the SQL marks
 *      `trial_ending_notified_at` in the same statement, so an overlapping or
 *      retried run cannot double-send).
 *   2. Expire everything past its end date and tell those firms they have
 *      dropped to the free tier.
 *
 * Secured by CRON_SECRET. Vercel Cron sends it as a Bearer token; the route
 * refuses to run if the variable is unset, so a misconfigured deploy fails
 * closed rather than exposing an unauthenticated mutation endpoint.
 */

const NOTICE_DAYS = 14;

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

type Recipient = { id: string; full_name: string; email: string | null };

async function loadRecipients(
  supabase: ReturnType<typeof createServiceClient>,
  profileIds: string[],
): Promise<Map<string, Recipient & { firmName: string }>> {
  const out = new Map<string, Recipient & { firmName: string }>();
  if (profileIds.length === 0) return out;

  const { data } = await supabase
    .from('profiles')
    .select('id, full_name, email, firm:firms(name)')
    .in('id', profileIds);

  for (const row of (data ?? []) as (Recipient & {
    firm: { name: string } | null;
  })[]) {
    out.set(row.id, {
      id: row.id,
      full_name: row.full_name,
      email: row.email,
      firmName: row.firm?.name ?? 'Your listing',
    });
  }
  return out;
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: 'CRON_SECRET is not set' }, { status: 500 });
  }
  if (request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const supabase = createServiceClient();
  const upgradeUrl = `${process.env.NEXT_PUBLIC_SITE_URL}/dashboard/upgrade`;

  // 1. Trials approaching their end date.
  let warned = 0;
  const { data: ending, error: endingErr } = await supabase.rpc(
    'trials_ending_within',
    { p_days: NOTICE_DAYS },
  );

  if (endingErr) {
    console.error('[cron] trials_ending_within failed', endingErr);
  } else {
    const rows = (ending ?? []) as { profile_id: string; ends_at: string }[];
    const people = await loadRecipients(
      supabase,
      rows.map((r) => r.profile_id),
    );
    for (const row of rows) {
      const person = people.get(row.profile_id);
      if (!person?.email) continue;
      void sendEmail(person.email, 'trialEnding', {
        name: person.full_name,
        firmName: person.firmName,
        daysLeft: daysUntil(row.ends_at),
        trialEndsOn: formatDate(row.ends_at),
        planLabel: PREMIUM_PLAN.labelWithInterval,
        upgradeUrl,
      });
      warned++;
    }
  }

  // 2. Everything past its end date. The DB trigger downgrades the profile;
  //    we only send the notice.
  let expired = 0;
  const { data: lapsed, error: lapsedErr } = await supabase.rpc(
    'expire_subscriptions',
  );

  if (lapsedErr) {
    console.error('[cron] expire_subscriptions failed', lapsedErr);
  } else {
    const rows = (lapsed ?? []) as { profile_id: string; was_trial: boolean }[];
    const people = await loadRecipients(
      supabase,
      rows.map((r) => r.profile_id),
    );
    for (const row of rows) {
      expired++;
      // Paying customers who lapse are a billing problem, not a trial ending;
      // do not send them the "your free period is over" copy.
      if (!row.was_trial) continue;
      const person = people.get(row.profile_id);
      if (!person?.email) continue;
      void sendEmail(person.email, 'trialEnded', {
        name: person.full_name,
        firmName: person.firmName,
        planLabel: PREMIUM_PLAN.labelWithInterval,
        upgradeUrl,
      });
    }
  }

  return NextResponse.json({ ok: true, warned, expired });
}
