import 'server-only';

/**
 * Paystack REST client — only the two calls we need.
 *
 * WHY ONE-OFF CHARGES AND NOT A PAYSTACK SUBSCRIPTION:
 * M-Pesa is the dominant payment method in Kenya, and Paystack's Pay with
 * M-PESA channel cannot do recurring payments. A Plan/Subscription would
 * therefore silently exclude most of our customers, or force them onto cards.
 * So premium is sold as a one-off annual charge that the firm re-buys, and the
 * renewal prompt is an email rather than an automatic debit.
 *
 * Amounts are always in the currency subunit. KES has 100 cents, so
 * KES 12,500 is sent as 1_250_000. Sending the major unit would undercharge
 * by 100x — see PREMIUM_PLAN.amountMinor.
 */

const BASE = 'https://api.paystack.co';

export type InitResult =
  | { ok: true; authorizationUrl: string; reference: string }
  | { ok: false; error: string };

export type VerifyResult =
  | {
      ok: true;
      status: string;
      reference: string;
      amount: number;
      currency: string;
      paidAt: string | null;
      channel: string | null;
      metadata: Record<string, unknown>;
    }
  | { ok: false; error: string };

function secret(): string | null {
  return process.env.PAYSTACK_SECRET_KEY || null;
}

async function call<T>(
  path: string,
  init?: RequestInit,
): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  const key = secret();
  if (!key) return { ok: false, error: 'Payments are not configured yet.' };

  try {
    const res = await fetch(`${BASE}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
    });

    const body = (await res.json().catch(() => null)) as
      | { status?: boolean; message?: string; data?: T }
      | null;

    if (!res.ok || !body?.status) {
      return {
        ok: false,
        error: body?.message ?? `Paystack returned ${res.status}.`,
      };
    }
    return { ok: true, data: body.data as T };
  } catch (err) {
    console.error('[paystack] request failed', path, err);
    return { ok: false, error: 'Could not reach Paystack. Please try again.' };
  }
}

/**
 * Creates a checkout session and returns the hosted payment page URL.
 *
 * We use the hosted page rather than the direct Charge API on purpose: it
 * renders the M-Pesa STK-push flow, the OTP step and the card fallback for us.
 * Hand-rolling that means owning a phone-number/OTP state machine and taking on
 * card data we have no reason to touch.
 */
export async function initializeTransaction(opts: {
  email: string;
  amountMinor: number;
  currency: string;
  reference: string;
  callbackUrl: string;
  metadata: Record<string, unknown>;
}): Promise<InitResult> {
  const res = await call<{ authorization_url: string; reference: string }>(
    '/transaction/initialize',
    {
      method: 'POST',
      body: JSON.stringify({
        email: opts.email,
        amount: opts.amountMinor,
        currency: opts.currency,
        reference: opts.reference,
        callback_url: opts.callbackUrl,
        // M-Pesa first: it is how most Kenyan firms will pay. Card is the
        // fallback for anyone without a Safaricom line (Paystack caps M-Pesa
        // at KES 150,000 per transaction, well above our price).
        channels: ['mobile_money', 'card'],
        metadata: opts.metadata,
      }),
    },
  );

  if (!res.ok) return { ok: false, error: res.error };
  return {
    ok: true,
    authorizationUrl: res.data.authorization_url,
    reference: res.data.reference,
  };
}

/**
 * Server-side verification of a transaction.
 *
 * The browser coming back to our callback URL proves nothing — anyone can hit
 * that URL with any reference. Never grant access off the redirect alone;
 * always verify against Paystack, and re-check the amount and currency.
 */
export async function verifyTransaction(
  reference: string,
): Promise<VerifyResult> {
  const res = await call<{
    status: string;
    reference: string;
    amount: number;
    currency: string;
    paid_at: string | null;
    channel: string | null;
    metadata: Record<string, unknown> | null;
  }>(`/transaction/verify/${encodeURIComponent(reference)}`);

  if (!res.ok) return { ok: false, error: res.error };
  return {
    ok: true,
    status: res.data.status,
    reference: res.data.reference,
    amount: res.data.amount,
    currency: res.data.currency,
    paidAt: res.data.paid_at,
    channel: res.data.channel,
    metadata: res.data.metadata ?? {},
  };
}
