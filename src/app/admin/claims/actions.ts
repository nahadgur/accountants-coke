'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireAdmin } from '@/lib/auth';
import { createServiceClient } from '@/lib/supabase/server';
import { sendEmail } from '@/lib/email';
import { slugify } from '@/lib/utils';
import { KENYAN_CITIES } from '@/lib/types';
import { TRIAL_MONTHS, PREMIUM_PLAN, trialEndsAt, formatDate } from '@/lib/pricing';

export type ReviewState =
  | { status: 'idle' }
  | { status: 'error'; message: string }
  | { status: 'success'; message: string };

const ApproveSchema = z.object({
  claim_id: z.string().uuid(),
  location: z.enum(KENYAN_CITIES as unknown as [string, ...string[]]),
  town: z.string().max(80).optional().or(z.literal('')),
  website: z.string().url().optional().or(z.literal('')),
});

const RejectSchema = z.object({
  claim_id: z.string().uuid(),
  review_note: z.string().max(500).optional().or(z.literal('')),
});

type Claim = {
  id: string;
  firm_name: string;
  firm_slug: string | null;
  claimant_name: string;
  claimant_role: string | null;
  claimant_email: string;
  claimant_phone: string | null;
  status: string;
};

/**
 * Finds a slug not already taken on `table`, appending -2, -3... on collision.
 * Firm names on the ICPAK register are not unique (several "X & Associates"),
 * and both firms.slug and profiles.slug carry unique constraints.
 */
async function uniqueSlug(
  supabase: ReturnType<typeof createServiceClient>,
  table: 'firms' | 'profiles',
  base: string,
): Promise<string> {
  const root = slugify(base) || 'firm';
  for (let n = 1; n < 50; n++) {
    const candidate = n === 1 ? root : `${root}-${n}`;
    const { data } = await supabase
      .from(table)
      .select('id')
      .eq('slug', candidate)
      .maybeSingle();
    if (!data) return candidate;
  }
  // Astronomically unlikely; fall back to something guaranteed free.
  return `${root}-${Math.floor(Date.now() / 1000)}`;
}

/**
 * Approves a firm claim. This is the step that turns a register entry into a
 * live, owned listing, so it does four things atomically enough to be safe if
 * re-run: creates the firm, provisions the claimant's account, creates their
 * accountant profile linked to the firm, and stamps the claim.
 *
 * Not wrapped in a DB transaction: the Supabase JS client cannot span one
 * across auth-admin and PostgREST calls. Each step is therefore idempotent or
 * guarded, and the claim is only marked approved once everything else lands.
 */
export async function approveClaim(
  _prev: ReviewState,
  formData: FormData,
): Promise<ReviewState> {
  const admin = await requireAdmin();

  const parsed = ApproveSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { status: 'error', message: 'Choose a location before approving.' };
  }
  const { claim_id, location, town, website } = parsed.data;

  const supabase = createServiceClient();

  const { data } = await supabase
    .from('firm_claims')
    .select('*')
    .eq('id', claim_id)
    .maybeSingle();
  const claim = data as Claim | null;

  if (!claim) return { status: 'error', message: 'Claim not found.' };
  if (claim.status !== 'pending') {
    return { status: 'error', message: `This claim is already ${claim.status}.` };
  }

  // 1. Provision the claimant's account. `invite` fails if the address already
  //    has an account, in which case a recovery link does the same job: both
  //    land the user on a set-a-password screen.
  let userId: string | null = null;
  let actionLink: string | null = null;

  const invite = await supabase.auth.admin.generateLink({
    type: 'invite',
    email: claim.claimant_email,
    options: { redirectTo: `${process.env.NEXT_PUBLIC_SITE_URL}/auth/callback` },
  });

  if (invite.data?.user && invite.data.properties?.action_link) {
    userId = invite.data.user.id;
    actionLink = invite.data.properties.action_link;
  } else {
    const recovery = await supabase.auth.admin.generateLink({
      type: 'recovery',
      email: claim.claimant_email,
      options: { redirectTo: `${process.env.NEXT_PUBLIC_SITE_URL}/auth/callback` },
    });
    if (!recovery.data?.user || !recovery.data.properties?.action_link) {
      return {
        status: 'error',
        message: `Could not provision an account for ${claim.claimant_email}. ${
          invite.error?.message ?? recovery.error?.message ?? ''
        }`.trim(),
      };
    }
    userId = recovery.data.user.id;
    actionLink = recovery.data.properties.action_link;
  }

  // 2. Create the firm, owned by that user.
  const firmSlug = claim.firm_slug || (await uniqueSlug(supabase, 'firms', claim.firm_name));
  const { data: firm, error: firmErr } = await supabase
    .from('firms')
    .insert({
      name: claim.firm_name,
      slug: firmSlug,
      owner_id: userId,
      location,
      town: town || null,
      website: website || null,
      is_published: true,
    })
    .select('id, slug')
    .single();

  if (firmErr || !firm) {
    return {
      status: 'error',
      message: `Could not create the firm: ${firmErr?.message ?? 'unknown error'}`,
    };
  }

  // 3. Create the claimant's accountant profile, attached to the firm. Upsert
  //    because a user who signed up before claiming already has a profile row.
  const profileSlug = await uniqueSlug(supabase, 'profiles', claim.claimant_name);
  const { error: profileErr } = await supabase.from('profiles').upsert(
    {
      id: userId,
      full_name: claim.claimant_name,
      slug: profileSlug,
      firm_id: firm.id,
      location,
      town: town || null,
      email: claim.claimant_email,
      phone: claim.claimant_phone,
      is_published: true,
    },
    { onConflict: 'id' },
  );

  if (profileErr) {
    return {
      status: 'error',
      message: `Firm created but the profile failed: ${profileErr.message}`,
    };
  }

  // 4. Start the introductory free period. Written as a normal active
  //    subscription with a future end date, flagged is_trial so the nudge
  //    emails never go to paying customers. The sync trigger on
  //    `subscriptions` flips the profile to premium; the nightly sweep
  //    (expire_subscriptions) takes it away again when the date passes.
  const trialEnd = trialEndsAt();
  const { error: trialErr } = await supabase.from('subscriptions').upsert(
    {
      profile_id: userId,
      provider: 'trial',
      status: 'active',
      is_trial: true,
      current_period_end: trialEnd.toISOString(),
    },
    { onConflict: 'profile_id' },
  );

  // Non-fatal: the firm is live either way, it just starts on the free tier.
  if (trialErr) console.error('[claims] trial not started', trialErr);

  // 5. Stamp the claim last, so a failure above leaves it pending and retryable.
  await supabase
    .from('firm_claims')
    .update({
      status: 'approved',
      firm_id: firm.id,
      reviewed_at: new Date().toISOString(),
      reviewed_by: admin.id,
    })
    .eq('id', claim_id);

  void sendEmail(claim.claimant_email, 'claimApproved', {
    name: claim.claimant_name,
    firmName: claim.firm_name,
    inviteUrl: actionLink as string,
    trialMonths: TRIAL_MONTHS,
    trialEndsOn: formatDate(trialEnd),
    planLabel: PREMIUM_PLAN.labelWithInterval,
  });

  revalidatePath('/admin/claims');
  revalidatePath(`/firms/${firm.slug}`);

  return {
    status: 'success',
    message: `${claim.firm_name} is live at /firms/${firm.slug}. Invite sent to ${claim.claimant_email}.`,
  };
}

export async function rejectClaim(
  _prev: ReviewState,
  formData: FormData,
): Promise<ReviewState> {
  const admin = await requireAdmin();

  const parsed = RejectSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: 'error', message: 'Could not reject that claim.' };

  const supabase = createServiceClient();
  const { data } = await supabase
    .from('firm_claims')
    .select('*')
    .eq('id', parsed.data.claim_id)
    .maybeSingle();
  const claim = data as Claim | null;

  if (!claim) return { status: 'error', message: 'Claim not found.' };
  if (claim.status !== 'pending') {
    return { status: 'error', message: `This claim is already ${claim.status}.` };
  }

  await supabase
    .from('firm_claims')
    .update({
      status: 'rejected',
      reviewed_at: new Date().toISOString(),
      reviewed_by: admin.id,
      review_note: parsed.data.review_note || null,
    })
    .eq('id', parsed.data.claim_id);

  void sendEmail(claim.claimant_email, 'claimRejected', {
    name: claim.claimant_name,
    firmName: claim.firm_name,
  });

  revalidatePath('/admin/claims');
  return { status: 'success', message: `Rejected ${claim.firm_name}.` };
}
