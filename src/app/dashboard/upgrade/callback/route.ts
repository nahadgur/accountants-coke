import { NextResponse, type NextRequest } from 'next/server';
import { getUser } from '@/lib/auth';
import { verifyTransaction } from '@/lib/paystack';
import { activateAnnualSubscription, isValidPremiumPayment } from '@/lib/billing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Where Paystack sends the customer back after paying.
 *
 * This redirect is NOT proof of payment — anyone can open this URL with any
 * reference. We verify server-side against Paystack, confirm the amount and
 * currency match the plan, and confirm the transaction belongs to the signed-in
 * user before granting anything.
 *
 * The webhook is the authoritative path; this exists so the customer sees the
 * result immediately instead of waiting on webhook delivery. Both call the same
 * idempotent activation, so whichever arrives first wins and the other no-ops.
 */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const reference = url.searchParams.get('reference') ?? url.searchParams.get('trxref');
  const back = (status: string) =>
    NextResponse.redirect(new URL(`/dashboard/upgrade?status=${status}`, url.origin));

  if (!reference) return back('missing');

  const user = await getUser();
  if (!user) return back('signin');

  const tx = await verifyTransaction(reference);
  if (!tx.ok) return back('unverified');

  if (!isValidPremiumPayment(tx)) {
    // Covers M-Pesa prompts the customer never confirmed, which come back
    // 'abandoned' or 'failed' rather than erroring.
    return back(tx.status === 'success' ? 'mismatch' : 'failed');
  }

  // The reference must belong to this account. Without this check a customer
  // could paste someone else's successful reference and claim their year.
  const paidFor = tx.metadata?.profile_id;
  if (typeof paidFor !== 'string' || paidFor !== user.id) {
    return back('mismatch');
  }

  await activateAnnualSubscription({
    profileId: user.id,
    reference: tx.reference,
  });

  return back('active');
}
