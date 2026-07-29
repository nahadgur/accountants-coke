import type { Metadata } from 'next';
import { requireAdmin } from '@/lib/auth';
import { createServiceClient } from '@/lib/supabase/server';
import { ClaimRow, type ClaimRowData } from './ClaimRow';

export const metadata: Metadata = {
  title: 'Firm claims',
  robots: { index: false, follow: false },
};

// Review queue: always read through, never cached.
export const dynamic = 'force-dynamic';

export default async function AdminClaimsPage() {
  await requireAdmin();

  // Service client: firm_claims holds contact details and has no public read.
  const supabase = createServiceClient();
  const { data } = await supabase
    .from('firm_claims')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200);

  const claims = (data as ClaimRowData[]) ?? [];
  const pending = claims.filter((c) => c.status === 'pending');
  const reviewed = claims.filter((c) => c.status !== 'pending');

  return (
    <div>
      <h1 className="font-display text-2xl font-extrabold tracking-tight text-navy-900">
        Firm claims
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-500">
        Verify each claimant against the ICPAK register before approving.
        Approving creates the firm, provisions the claimant&rsquo;s account and
        emails them a link to set a password. They can post jobs once they sign in.
      </p>

      <h2 className="mt-10 text-sm font-semibold uppercase tracking-wide text-slate-400">
        Pending ({pending.length})
      </h2>
      {pending.length === 0 ? (
        <p className="mt-4 rounded-2xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-400">
          Nothing waiting for review.
        </p>
      ) : (
        <ul className="mt-4 space-y-4">
          {pending.map((c) => (
            <ClaimRow key={c.id} claim={c} />
          ))}
        </ul>
      )}

      {reviewed.length > 0 && (
        <>
          <h2 className="mt-12 text-sm font-semibold uppercase tracking-wide text-slate-400">
            Reviewed ({reviewed.length})
          </h2>
          <ul className="mt-4 space-y-4">
            {reviewed.map((c) => (
              <ClaimRow key={c.id} claim={c} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
