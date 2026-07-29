'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireAdmin } from '@/lib/auth';
import { createServiceClient } from '@/lib/supabase/server';

/**
 * Admin mutations shared across the firms / jobs / members screens.
 *
 * Every one re-checks `requireAdmin()`. A Server Action is a public HTTP
 * endpoint: the layout guard stops someone loading the page, it does not stop
 * them POSTing to the action.
 *
 * All writes go through the service client, which bypasses RLS by design —
 * that is exactly why the guard above it is not optional.
 */

const Id = z.object({ id: z.string().uuid() });

async function flip(
  table: string,
  id: string,
  patch: Record<string, unknown>,
  paths: string[],
) {
  const supabase = createServiceClient();
  const { error } = await supabase.from(table).update(patch).eq('id', id);
  for (const p of paths) revalidatePath(p);
  return error?.message ?? null;
}

// ------------------------------------------------------------------ firms
export async function setFirmPublished(formData: FormData) {
  await requireAdmin();
  const { id } = Id.parse({ id: formData.get('id') });
  const next = formData.get('next') === 'true';
  await flip('firms', id, { is_published: next }, ['/admin/firms', '/directory']);
}

// ------------------------------------------------------------------- jobs
export async function setJobPublished(formData: FormData) {
  await requireAdmin();
  const { id } = Id.parse({ id: formData.get('id') });
  const next = formData.get('next') === 'true';
  await flip('job_postings', id, { is_published: next }, ['/admin/jobs', '/jobs']);
}

export async function setJobFeatured(formData: FormData) {
  await requireAdmin();
  const { id } = Id.parse({ id: formData.get('id') });
  const next = formData.get('next') === 'true';
  // Featuring by hand is legitimate (a comped listing); the billing webhook
  // sets the same flag when an add-on is paid for.
  await flip('job_postings', id, { is_featured: next }, ['/admin/jobs', '/jobs']);
}

export async function extendJob(formData: FormData) {
  await requireAdmin();
  const { id } = Id.parse({ id: formData.get('id') });
  const days = Number(formData.get('days') ?? 30);
  if (!Number.isFinite(days) || days < 1 || days > 365) return;

  const supabase = createServiceClient();
  const { data } = await supabase
    .from('job_postings')
    .select('expires_at')
    .eq('id', id)
    .maybeSingle();

  // Extend from today when the listing has already lapsed, otherwise from its
  // current end date — so extending a dead job actually brings it back.
  const current = (data as { expires_at: string } | null)?.expires_at;
  const from =
    current && new Date(current) > new Date() ? new Date(current) : new Date();
  from.setDate(from.getDate() + days);

  await flip('job_postings', id, { expires_at: from.toISOString() }, [
    '/admin/jobs',
    '/jobs',
  ]);
}

// ---------------------------------------------------------------- members
export async function setVerified(formData: FormData) {
  await requireAdmin();
  const { id } = Id.parse({ id: formData.get('id') });
  const next = formData.get('next') === 'true';
  await flip('profiles', id, { is_verified: next }, ['/admin/members', '/directory']);
}

export async function setAdmin(formData: FormData) {
  const me = await requireAdmin();
  const { id } = Id.parse({ id: formData.get('id') });
  const next = formData.get('next') === 'true';
  // Guard against locking yourself out of the only admin account.
  if (id === me.id && !next) return;
  await flip('profiles', id, { is_admin: next }, ['/admin/members']);
}

/**
 * Grants or extends a free period by hand — for a firm we onboard directly,
 * or to make good on a support issue.
 *
 * Writes a trial subscription; the sync trigger promotes the profile to
 * premium and the nightly sweep takes it away when the date passes.
 */
export async function grantTrial(formData: FormData) {
  await requireAdmin();
  const { id } = Id.parse({ id: formData.get('id') });
  const months = Number(formData.get('months') ?? 6);
  if (!Number.isFinite(months) || months < 1 || months > 24) return;

  const end = new Date();
  end.setMonth(end.getMonth() + months);

  const supabase = createServiceClient();
  await supabase.from('subscriptions').upsert(
    {
      profile_id: id,
      provider: 'trial',
      status: 'active',
      is_trial: true,
      current_period_end: end.toISOString(),
      // Clear the nudge stamp so the new period gets its own warning email.
      trial_ending_notified_at: null,
    },
    { onConflict: 'profile_id' },
  );

  revalidatePath('/admin/members');
  revalidatePath('/admin');
}

/** Ends premium immediately (abuse, refund, or a mistaken grant). */
export async function endPremium(formData: FormData) {
  await requireAdmin();
  const { id } = Id.parse({ id: formData.get('id') });

  const supabase = createServiceClient();
  await supabase
    .from('subscriptions')
    .update({ status: 'canceled', current_period_end: new Date().toISOString() })
    .eq('profile_id', id);

  revalidatePath('/admin/members');
  revalidatePath('/admin');
}
