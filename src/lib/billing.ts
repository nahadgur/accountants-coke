import 'server-only';
import { createServiceClient } from '@/lib/supabase/server';
import { sendEmail } from '@/lib/email';
import { PREMIUM_PLAN, formatDate } from '@/lib/pricing';

/**
 * Activates a paid year of premium.
 *
 * Called from BOTH the Paystack webhook and the browser callback, because
 * either can arrive first and neither is guaranteed to arrive at all — the
 * webhook can be delayed, and the customer can close the tab before the
 * redirect. Whichever lands first activates; the other becomes a no-op.
 *
 * Idempotency is by `provider_ref`: if the stored reference already matches
 * this transaction, we have processed it and do nothing. Without that, a
 * webhook retry would silently add another year per delivery.
 */
export async function activateAnnualSubscription(opts: {
  profileId: string;
  reference: string;
}): Promise<{ activated: boolean; periodEnd: string }> {
  const supabase = createServiceClient();

  const { data: existing } = await supabase
    .from('subscriptions')
    .select('provider_ref, current_period_end, status')
    .eq('profile_id', opts.profileId)
    .maybeSingle();

  const current = existing as {
    provider_ref: string | null;
    current_period_end: string | null;
    status: string;
  } | null;

  if (current?.provider_ref === opts.reference && current.status === 'active') {
    return { activated: false, periodEnd: current.current_period_end ?? '' };
  }

  // Renewing early should add a year to what is left, not throw it away. A
  // lapsed or trial period starts the year from today instead.
  const now = new Date();
  const existingEnd = current?.current_period_end
    ? new Date(current.current_period_end)
    : null;
  const from = existingEnd && existingEnd > now ? existingEnd : now;
  const periodEnd = new Date(from);
  periodEnd.setFullYear(periodEnd.getFullYear() + 1);

  await supabase.from('subscriptions').upsert(
    {
      profile_id: opts.profileId,
      provider: 'paystack',
      provider_ref: opts.reference,
      status: 'active',
      is_trial: false,
      current_period_end: periodEnd.toISOString(),
      // A paid year gets its own end-of-term reminder.
      trial_ending_notified_at: null,
    },
    { onConflict: 'profile_id' },
  );

  // Receipt. Fire-and-forget: the subscription is already active.
  const { data: profile } = await supabase
    .from('profiles')
    .select('full_name, email, firm:firms(name)')
    .eq('id', opts.profileId)
    .maybeSingle();

  const p = profile as {
    full_name: string;
    email: string | null;
    firm: { name: string } | null;
  } | null;

  if (p?.email) {
    void sendEmail(p.email, 'subscriptionActivated', {
      name: p.full_name,
      firmName: p.firm?.name ?? 'Your listing',
      planLabel: PREMIUM_PLAN.labelWithInterval,
      renewsOn: formatDate(periodEnd),
      reference: opts.reference,
    });
  }

  return { activated: true, periodEnd: periodEnd.toISOString() };
}

/**
 * Checks a verified Paystack transaction really is the premium plan before we
 * grant anything. Guards against a reference for some other (cheaper) charge
 * being replayed at the activation endpoint.
 */
export function isValidPremiumPayment(tx: {
  status: string;
  amount: number;
  currency: string;
}): boolean {
  return (
    tx.status === 'success' &&
    tx.currency === PREMIUM_PLAN.currency &&
    tx.amount >= PREMIUM_PLAN.amountMinor
  );
}
