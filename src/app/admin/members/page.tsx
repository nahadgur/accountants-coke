import type { Metadata } from 'next';
import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { createServiceClient } from '@/lib/supabase/server';
import { AdminTable, Td, Pill } from '@/components/admin/table';
import { PREMIUM_PLAN, TRIAL_MONTHS, formatDate, daysUntil } from '@/lib/pricing';
import { setVerified, setAdmin, grantTrial, endPremium } from '../actions';

export const metadata: Metadata = {
  title: 'Members',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

type Row = {
  id: string;
  full_name: string;
  slug: string | null;
  email: string | null;
  location: string;
  design_tier: string;
  monthly_subscription_active: boolean;
  is_verified: boolean;
  is_admin: boolean;
  created_at: string;
  firm: { name: string } | null;
};

type Sub = {
  profile_id: string;
  is_trial: boolean;
  status: string;
  current_period_end: string | null;
};

export default async function AdminMembersPage({
  searchParams,
}: {
  searchParams: Promise<{ me?: string }>;
}) {
  const me = await requireAdmin();
  await searchParams;
  const supabase = createServiceClient();

  const [{ data: profileData }, { data: subData }] = await Promise.all([
    supabase
      .from('profiles')
      .select('*, firm:firms(name)')
      .order('created_at', { ascending: false })
      .limit(500),
    supabase.from('subscriptions').select('profile_id, is_trial, status, current_period_end'),
  ]);

  const members = (profileData as Row[]) ?? [];
  const subs = new Map(
    ((subData as Sub[]) ?? []).map((s) => [s.profile_id, s]),
  );

  return (
    <div>
      <h1 className="font-display text-2xl font-extrabold tracking-tight text-navy-900">
        Members
      </h1>
      <p className="mt-1 text-sm leading-relaxed text-slate-500">
        Everyone with a profile. Granting a free period writes a trial
        subscription; the nightly sweep ends it automatically. Premium is{' '}
        {PREMIUM_PLAN.labelWithInterval}.
      </p>

      <div className="mt-6">
        <AdminTable
          head={['Member', 'Firm', 'Plan', 'Flags', '']}
          empty="No members yet."
        >
          {members.map((m) => {
            const sub = subs.get(m.id);
            const live =
              sub?.status === 'active' &&
              !!sub.current_period_end &&
              new Date(sub.current_period_end) > new Date();
            const premium = m.design_tier === 'premium' && m.monthly_subscription_active;

            return (
              <tr key={m.id}>
                <Td>
                  <span className="font-medium">{m.full_name}</span>
                  <span className="mt-0.5 block text-xs text-slate-400">
                    {m.email ?? 'no email'}
                  </span>
                  {m.slug && (
                    <Link
                      href={`/directory/${m.slug}`}
                      className="mt-0.5 block text-xs text-slate-400 hover:underline"
                    >
                      /directory/{m.slug}
                    </Link>
                  )}
                </Td>
                <Td muted>{m.firm?.name ?? '—'}</Td>
                <Td>
                  {!premium ? (
                    <Pill tone="neutral">Free</Pill>
                  ) : live && sub?.is_trial ? (
                    <>
                      <Pill tone="warn">Free period</Pill>
                      <span className="mt-1 block text-xs tabular-nums text-slate-400">
                        {daysUntil(sub.current_period_end!)}d left ·{' '}
                        {formatDate(sub.current_period_end!)}
                      </span>
                    </>
                  ) : (
                    <>
                      <Pill tone="good">Paying</Pill>
                      {sub?.current_period_end && (
                        <span className="mt-1 block text-xs tabular-nums text-slate-400">
                          to {formatDate(sub.current_period_end)}
                        </span>
                      )}
                    </>
                  )}
                </Td>
                <Td>
                  <div className="flex flex-col gap-1">
                    {m.is_verified && <Pill tone="good">Verified</Pill>}
                    {m.is_admin && <Pill tone="warn">Admin</Pill>}
                  </div>
                </Td>
                <Td>
                  <div className="flex flex-col items-start gap-1.5">
                    <form action={setVerified}>
                      <input type="hidden" name="id" value={m.id} />
                      <input type="hidden" name="next" value={String(!m.is_verified)} />
                      <button className="whitespace-nowrap text-xs font-semibold text-slate-500 hover:text-navy-900">
                        {m.is_verified ? 'Unverify' : 'Verify'}
                      </button>
                    </form>

                    <form action={grantTrial}>
                      <input type="hidden" name="id" value={m.id} />
                      <input type="hidden" name="months" value={String(TRIAL_MONTHS)} />
                      <button className="whitespace-nowrap text-xs font-semibold text-slate-500 hover:text-navy-900">
                        Grant {TRIAL_MONTHS}mo free
                      </button>
                    </form>

                    {premium && (
                      <form action={endPremium}>
                        <input type="hidden" name="id" value={m.id} />
                        <button className="whitespace-nowrap text-xs font-semibold text-slate-500 hover:text-rose-600">
                          End premium
                        </button>
                      </form>
                    )}

                    {/* Never offer to demote yourself — it is the fastest way
                        to lock everyone out of the admin area. */}
                    {m.id !== me.id && (
                      <form action={setAdmin}>
                        <input type="hidden" name="id" value={m.id} />
                        <input type="hidden" name="next" value={String(!m.is_admin)} />
                        <button className="whitespace-nowrap text-xs font-semibold text-slate-400 hover:text-navy-900">
                          {m.is_admin ? 'Remove admin' : 'Make admin'}
                        </button>
                      </form>
                    )}
                  </div>
                </Td>
              </tr>
            );
          })}
        </AdminTable>
      </div>
    </div>
  );
}
