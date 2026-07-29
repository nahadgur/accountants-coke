/**
 * Single source of truth for plan pricing and the introductory free period.
 *
 * Kept in one place because the same numbers appear in the upgrade page, the
 * claim-approval email, the trial-ending nudge and (once Paystack is wired) the
 * charge itself. They must never drift apart.
 *
 * Priced in KES to match the rest of the site (job add-ons are KES 3,000 /
 * 5,000) and because Kenyan firms should not be quoted in dollars.
 *
 * KES 12,500 is the round-number equivalent of the ~$99/year target: at the
 * 29 Jul 2026 rate of 129.48 KES/USD, $99 is KES 12,818, so 12,500 sits just
 * under and reads as a set price rather than a conversion.
 *
 * REVIEW THIS ANNUALLY. It is a fixed shilling price, so if the shilling
 * weakens the dollar value drifts down with it.
 */

export const TRIAL_MONTHS = 6;

export const PREMIUM_PLAN = {
  currency: 'KES' as const,
  amount: 12_500,
  /**
   * Charge amount in minor units. Paystack takes KES in cents like it does
   * NGN in kobo — confirm against your Paystack dashboard before going live,
   * because sending the major unit here would undercharge by 100x.
   */
  amountMinor: 1_250_000,
  interval: 'year' as const,
  /** Display strings used in UI and email copy. */
  label: 'KES 12,500',
  labelWithInterval: 'KES 12,500/year',
} as const;

export const FREE_FEATURES = [
  'Listed in the directory',
  'Basic public profile',
  'Post jobs (standard)',
];

export const PREMIUM_FEATURES = [
  'Pinned to the top of search results',
  'Verified trust badge',
  'Contact details & WhatsApp button visible',
  'Custom header image & avatar',
  'Matched client leads delivered to you',
  'Embedded Calendly booking',
];

/** Trial end date for a claim approved now. */
export function trialEndsAt(from: Date = new Date()): Date {
  const end = new Date(from);
  end.setMonth(end.getMonth() + TRIAL_MONTHS);
  return end;
}

/** Whole days from now until `date`, floored at 0. */
export function daysUntil(date: string | Date): number {
  const ms = new Date(date).getTime() - Date.now();
  return Math.max(0, Math.ceil(ms / 86_400_000));
}

export function formatDate(date: string | Date): string {
  return new Date(date).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}
