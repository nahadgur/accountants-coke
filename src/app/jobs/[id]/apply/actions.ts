'use server';

import { z } from 'zod';
import { createClient, createServiceClient } from '@/lib/supabase/server';
import { sendEmail } from '@/lib/email';

const ApplySchema = z.object({
  job_id: z.string().uuid(),
  applicant_name: z.string().min(2).max(120),
  applicant_email: z.string().email(),
  applicant_phone: z.string().max(20).optional().or(z.literal('')),
  cv_url: z.string().url().optional().or(z.literal('')),
  cover_note: z.string().max(3000).optional().or(z.literal('')),
});

export type ApplyState =
  | { status: 'idle' }
  | { status: 'error'; message: string }
  | { status: 'success' };

export async function applyToJob(
  _prev: ApplyState,
  formData: FormData,
): Promise<ApplyState> {
  const parsed = ApplySchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { status: 'error', message: 'Please check your details and try again.' };
  }
  const d = parsed.data;

  // RLS allows public insert only when the job is published + unexpired.
  // The applications_count trigger increments the job automatically.
  const supabase = await createClient();
  const { error } = await supabase.from('job_applications').insert({
    job_id: d.job_id,
    applicant_name: d.applicant_name,
    applicant_email: d.applicant_email,
    applicant_phone: d.applicant_phone || null,
    cv_url: d.cv_url || null,
    cover_note: d.cover_note || null,
  });

  if (error) {
    return { status: 'error', message: 'This role may no longer be open.' };
  }

  void notifyApplication(d);
  return { status: 'success' };
}

/**
 * Emails the employer their new applicant, and the applicant a receipt.
 *
 * Runs on the service client because it needs the poster's auth email, which
 * is not reachable under RLS. Deliberately not awaited by the caller: the
 * application row is already committed and counted, so nothing here can make
 * the submission fail.
 */
async function notifyApplication(d: z.infer<typeof ApplySchema>) {
  try {
    const admin = createServiceClient();

    type JobRow = {
      title: string;
      direct_employer: string | null;
      posted_by: string | null;
      firm: { name: string } | null;
    };

    const { data } = await admin
      .from('job_postings')
      .select('title, direct_employer, posted_by, firm:firms(name)')
      .eq('id', d.job_id)
      .maybeSingle();
    const job = data as JobRow | null;

    if (!job) return;
    const employer = job.firm?.name ?? job.direct_employer ?? 'the employer';

    void sendEmail(d.applicant_email, 'applicationReceived', {
      name: d.applicant_name,
      jobTitle: job.title,
      employer,
    });

    if (!job.posted_by) return;
    const { data: poster } = await admin.auth.admin.getUserById(job.posted_by);
    const to = poster?.user?.email;
    if (!to) return;

    void sendEmail(to, 'newApplication', {
      name: (poster.user.user_metadata?.full_name as string) ?? employer,
      jobTitle: job.title,
      applicantName: d.applicant_name,
      applicantEmail: d.applicant_email,
      applicantPhone: d.applicant_phone || null,
      cvUrl: d.cv_url || null,
      coverNote: d.cover_note || null,
      manageUrl: `${process.env.NEXT_PUBLIC_SITE_URL}/dashboard/jobs/${d.job_id}`,
    });
  } catch (err) {
    console.error('[apply] notification failed', err);
  }
}
