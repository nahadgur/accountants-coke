'use server';

import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { createServiceClient } from '@/lib/supabase/server';
import { initializeTransaction } from '@/lib/paystack';
import { PREMIUM_PLAN } from '@/lib/pricing';

export type CheckoutState = { error?: string } | undefined;

/**
 * Starts a Paystack checkout for one year of premium.
 *
 * The amount and currency come from PREMIUM_PLAN and are never read from the
 * form: a price posted by the browser is a price the customer can edit.
 */
export async function startCheckout(
  _prev: CheckoutState,
  _formData: FormData,
): Promise<CheckoutState> {
  const user = await requireUser();

  // Billing email: prefer the profile's, fall back to the auth account's.
  let email = user.email ?? null;
  try {
    const { data } = await createServiceClient()
      .from('profiles')
      .select('email')
      .eq('id', user.id)
      .maybeSingle();
    email = (data as { email: string | null } | null)?.email ?? email;
  } catch {
    // fall through to the auth email
  }

  if (!email) {
    return { error: 'Add an email address to your profile before paying.' };
  }

  // Prefixed and unique so it is obvious in the Paystack dashboard what a
  // reference was for, and so a retry never collides with an earlier attempt.
  const reference = `prem-${user.id.slice(0, 8)}-${Date.now().toString(36)}`;

  const init = await initializeTransaction({
    email,
    amountMinor: PREMIUM_PLAN.amountMinor,
    currency: PREMIUM_PLAN.currency,
    reference,
    callbackUrl: `${process.env.NEXT_PUBLIC_SITE_URL}/dashboard/upgrade/callback`,
    metadata: {
      profile_id: user.id,
      purpose: 'subscription',
      plan: 'premium_annual',
    },
  });

  if (!init.ok) return { error: init.error };

  // Outside the try/catch above: redirect() works by throwing.
  redirect(init.authorizationUrl);
}
