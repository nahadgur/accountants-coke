import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ShieldCheck,
  Building2,
  Briefcase,
  FileText,
  Inbox,
  Sparkles,
  BadgeCheck,
} from 'lucide-react';
import { requireAdmin } from '@/lib/auth';
import { createServiceClient } from '@/lib/supabase/server';
import { StatTile } from '@/components/admin/StatTile';
import { PREMIUM_PLAN, formatDate } from '@/lib/pricing';

export const metadata: Metadata = {
  title: 'Admin',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

type Client = ReturnType<typeof createServiceClient>;

/**
 * Row count only — `head: true` sends the count back without any rows.
 * Fails soft to 0 so one unreachable table cannot blank the whole overview.
 */
async function count(
  supabase: Client,
  table: string,
  filters: Record<string, unknown> = {},
): Promise<number> {
  try {
    let q = supabase.from(table).select('*', { count: 'exact', head: true });
    for (const [column, value] of Object.entries(filters)) q = q.eq(column, value);
    const { count: n } = await q;
    return n ?? 0;
  } catch {
    return 0;
  }
}

export default async function AdminOverviewPage() {
  await requireAdmin();
  const supabase = createServiceClient();
  const now = new Date().toISOString();

  const [
    pendingClaims,
    firms,
    liveJobs,
    applications,
    openLeads,
    trials,
    paying,
    verified,
  ] = await Promise.all([
    count(supabase, 'firm_claims', { status: 'pending' }),
    count(supabase, 'firms', { is_published: true }),
    count(supabase, 'job_postings', { is_published: true }),
    count(supabase, 'job_applications'),
    count(supabase, 'leads', { status: 'open' }),
    count(supabase, 'subscriptions', { is_trial: true, status: 'active' }),
    count(supabase, 'subscriptions', { is_trial: false, status: 'active' }),
    count(supabase, 'profiles', { is_verified: true }),
  ]);

  // Trials closest to expiry — the ones worth a nudge before the cron gets them.
  const { data: endingSoon } = await supabase
    .from('subscriptions')
    .select('profile_id, current_period_end, profile:profiles(full_name, firm:firms(name))')
    .eq('is_trial', true)
    .eq('status', 'active')
    .gt('current_period_end', now)
    .order('current_period_end', { ascending: true })
    .limit(5);

  const soon = (endingSoon ?? []) as {
    profile_id: string;
    current_period_end: string;
    profile: { full_name: string; firm: { name: string } | null } | null;
  }[];

  return (
    <div>
      <h1 className="font-display text-2xl font-extrabold tracking-tight text-navy-900">
        Overview
      </h1>
      <p className="mt-1 text-sm text-slate-500">
        Everything on the platform at a glance. Premium is{' '}
        {PREMIUM_PLAN.labelWithInterval} after the free period.
      </p>

      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label="Pending claims"
          value={pendingClaims}
          icon={ShieldCheck}
          href="/admin/claims"
          attention
          hint="Nothing waiting"
        />
        <StatTile
          label="Live firms"
          value={firms}
          icon={Building2}
          href="/admin/firms"
          hint="Claimed and published"
        />
        <StatTile
          label="Live jobs"
          value={liveJobs}
          icon={Briefcase}
          href="/admin/jobs"
          hint="Published on the board"
        />
        <StatTile
          label="Applications"
          value={applications}
          icon={FileText}
          hint="All time"
        />
        <StatTile
          label="Open leads"
          value={openLeads}
          icon={Inbox}
          href="/admin/leads"
          hint="Unclaimed enquiries"
        />
        <StatTile
          label="Free periods running"
          value={trials}
          icon={Sparkles}
          href="/admin/members"
          hint="Not yet paying"
        />
        <StatTile
          label="Paying"
          value={paying}
          icon={Sparkles}
          href="/admin/members"
          hint={`At ${PREMIUM_PLAN.labelWithInterval}`}
        />
        <StatTile
          label="Verified"
          value={verified}
          icon={BadgeCheck}
          href="/admin/members"
          hint="Badge granted"
        />
      </div>

      <h2 className="mt-10 text-sm font-semibold uppercase tracking-wide text-slate-400">
        Free periods ending soonest
      </h2>
      {soon.length === 0 ? (
        <p className="mt-3 rounded-2xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-400">
          No free periods running.
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
          {soon.map((s) => (
            <li
              key={s.profile_id}
              className="flex items-center justify-between px-4 py-3 text-sm"
            >
              <span className="text-navy-900">
                {s.profile?.firm?.name ?? s.profile?.full_name ?? 'Unknown'}
              </span>
              <span className="tabular-nums text-slate-400">
                {formatDate(s.current_period_end)}
              </span>
            </li>
          ))}
        </ul>
      )}

      <p className="mt-6 text-xs text-slate-400">
        Free periods end automatically via the nightly sweep at{' '}
        <code>/api/cron/subscriptions</code>. If that cron is not running,
        nothing ever expires.{' '}
        <Link href="/admin/members" className="underline">
          Manage members
        </Link>
      </p>
    </div>
  );
}
