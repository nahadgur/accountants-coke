import { Check, Sparkles } from 'lucide-react';
import { getUser, getCurrentProfile } from '@/lib/auth';
import { createServiceClient } from '@/lib/supabase/server';
import { Button } from '@/components/ui/button';
import { UpgradeButton } from './UpgradeButton';
import {
  PREMIUM_PLAN,
  FREE_FEATURES,
  PREMIUM_FEATURES,
  formatDate,
  daysUntil,
} from '@/lib/pricing';

export const metadata = { title: 'Upgrade to Premium', robots: { index: false } };

export const dynamic = 'force-dynamic';

type Sub = {
  is_trial: boolean;
  status: string;
  current_period_end: string | null;
};

const STATUS_MESSAGE: Record<string, { tone: 'good' | 'bad'; text: string }> = {
  active: {
    tone: 'good',
    text: 'Payment received. Your premium year is active and a receipt is on its way.',
  },
  failed: {
    tone: 'bad',
    text: 'That payment did not go through. If you dismissed the M-Pesa prompt, just try again.',
  },
  unverified: {
    tone: 'bad',
    text: 'We could not confirm that payment with Paystack. Nothing has been charged twice — contact us if money left your account.',
  },
  mismatch: {
    tone: 'bad',
    text: 'That payment reference does not match this account. Contact us and we will sort it out.',
  },
  missing: { tone: 'bad', text: 'No payment reference came back. Please try again.' },
  signin: { tone: 'bad', text: 'Sign in again to finish activating your payment.' },
};

export default async function UpgradePage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const profile = await getCurrentProfile();
  const user = await getUser();
  const status = (await searchParams).status;
  const notice = status ? STATUS_MESSAGE[status] : undefined;
  const premium =
    profile?.design_tier === 'premium' && profile.monthly_subscription_active;

  // Read the subscription for trial state. Service client: `subscriptions` is
  // owner-readable, but this page also runs before a profile row settles.
  let sub: Sub | null = null;
  if (user) {
    try {
      const { data } = await createServiceClient()
        .from('subscriptions')
        .select('is_trial, status, current_period_end')
        .eq('profile_id', user.id)
        .maybeSingle();
      sub = data as Sub | null;
    } catch {
      sub = null;
    }
  }

  const onTrial =
    !!sub?.is_trial &&
    sub.status === 'active' &&
    !!sub.current_period_end &&
    new Date(sub.current_period_end) > new Date();
  const trialDaysLeft = onTrial ? daysUntil(sub!.current_period_end!) : 0;
  /** Premium that was actually paid for, as opposed to an active free period. */
  const paid = premium && !onTrial;
  /** Checkout stays hidden until there is a merchant account to collect into. */
  const paymentsLive = !!process.env.PAYSTACK_SECRET_KEY;

  return (
    <div>
      <h1 className="text-2xl font-bold text-navy-900">Choose your plan</h1>
      <p className="mt-1 text-sm text-slate-500">
        Upgrade any time. Cancel any time. We never charge you automatically.
      </p>

      {notice && (
        <p
          className={`mt-6 rounded-xl p-4 text-sm ${
            notice.tone === 'good'
              ? 'bg-emerald-50 text-emerald-800'
              : 'bg-rose-50 text-rose-800'
          }`}
        >
          {notice.text}
        </p>
      )}

      {onTrial && (
        <div className="mt-6 flex items-start gap-3 rounded-2xl border border-gold-500/40 bg-gold-50/60 p-5">
          <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-gold-600" />
          <div>
            <p className="font-semibold text-navy-900">
              You have every premium feature free for another {trialDaysLeft}{' '}
              day{trialDaysLeft === 1 ? '' : 's'}
            </p>
            <p className="mt-1 text-sm leading-relaxed text-slate-600">
              Your introductory period runs to{' '}
              {formatDate(sub!.current_period_end!)}. After that your listing
              reverts to the free tier unless you continue for{' '}
              {PREMIUM_PLAN.labelWithInterval}. We will email you before it ends.
            </p>
          </div>
        </div>
      )}

      <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="font-semibold text-navy-900">Free</h2>
          <p className="mt-1 text-3xl font-bold text-navy-900">
            KES 0
            <span className="text-base font-normal text-slate-400">/year</span>
          </p>
          <ul className="mt-5 space-y-2 text-sm text-slate-600">
            {FREE_FEATURES.map((f) => (
              <li key={f} className="flex items-center gap-2">
                <Check className="h-4 w-4 text-slate-400" />
                {f}
              </li>
            ))}
          </ul>
          <Button variant="outline" disabled className="mt-6 w-full">
            {premium ? 'Reverts here when premium ends' : 'Current plan'}
          </Button>
        </div>

        <div className="rounded-2xl border-2 border-gold-500 bg-white p-6">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-navy-900">Premium</h2>
            {onTrial && (
              <span className="rounded-full bg-gold-500 px-2.5 py-0.5 text-xs font-semibold text-navy-900">
                Free until {formatDate(sub!.current_period_end!)}
              </span>
            )}
          </div>
          <p className="mt-1 text-3xl font-bold text-navy-900">
            {PREMIUM_PLAN.label}
            <span className="text-base font-normal text-slate-400">
              /{PREMIUM_PLAN.interval}
            </span>
          </p>
          <ul className="mt-5 space-y-2 text-sm text-slate-600">
            {PREMIUM_FEATURES.map((f) => (
              <li key={f} className="flex items-center gap-2">
                <Check className="h-4 w-4 text-emerald-500" />
                {f}
              </li>
            ))}
          </ul>
          {paid ? (
            <Button variant="premium" className="mt-6 w-full" disabled>
              You’re Premium ✓
            </Button>
          ) : !paymentsLive ? (
            // No Paystack key yet (pending a Kenyan merchant account). Say so
            // plainly rather than letting someone click through to an error.
            <>
              <Button variant="premium" className="mt-6 w-full" disabled>
                Payments opening soon
              </Button>
              <p className="mt-2 text-center text-xs text-slate-400">
                M-Pesa payment is not switched on yet. Your listing keeps every
                premium feature until your free period ends, and we will email
                you when you can pay.
              </p>
            </>
          ) : (
            <UpgradeButton
              label={
                onTrial
                  ? `Continue for ${PREMIUM_PLAN.labelWithInterval}`
                  : `Pay ${PREMIUM_PLAN.labelWithInterval}`
              }
            />
          )}
        </div>
      </div>

      <p className="mt-4 text-xs text-slate-400">
        Premium is a one-off payment for a full year, not a standing order —
        M-Pesa cannot take recurring payments, and we would not set one up if it
        could. We email you before the year is up so you can decide.
      </p>
    </div>
  );
}
