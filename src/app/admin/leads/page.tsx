import type { Metadata } from 'next';
import { requireAdmin } from '@/lib/auth';
import { createServiceClient } from '@/lib/supabase/server';
import { AdminTable, Td, Pill } from '@/components/admin/table';
import { formatDate } from '@/lib/pricing';

export const metadata: Metadata = {
  title: 'Leads',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

type Row = {
  id: string;
  client_name: string;
  client_email: string;
  client_phone: string | null;
  service_needed: string;
  location: string;
  town: string | null;
  message: string | null;
  status: string;
  created_at: string;
  recipients: { profile_id: string; viewed_at: string | null; claimed_at: string | null }[];
};

const TONE: Record<string, 'good' | 'warn' | 'neutral' | 'bad'> = {
  open: 'warn',
  routed: 'neutral',
  claimed: 'good',
  closed: 'neutral',
};

export default async function AdminLeadsPage() {
  await requireAdmin();
  const supabase = createServiceClient();

  const { data } = await supabase
    .from('leads')
    .select('*, recipients:lead_recipients(profile_id, viewed_at, claimed_at)')
    .order('created_at', { ascending: false })
    .limit(200);

  const leads = (data as Row[]) ?? [];
  const unrouted = leads.filter((l) => (l.recipients ?? []).length === 0);

  return (
    <div>
      <h1 className="font-display text-2xl font-extrabold tracking-tight text-navy-900">
        Leads
      </h1>
      <p className="mt-1 text-sm leading-relaxed text-slate-500">
        Client enquiries from the match form. Each is routed to at most three
        matching premium professionals and never broadcast.
      </p>

      {unrouted.length > 0 && (
        <p className="mt-4 rounded-xl border border-amber-300 bg-amber-50/60 p-4 text-sm text-amber-800">
          <strong>{unrouted.length}</strong> enquir
          {unrouted.length === 1 ? 'y' : 'ies'} reached nobody. Routing only
          matches <em>active premium</em> profiles, so with no paying or
          in-trial firms in that specialism the lead has nowhere to go.
        </p>
      )}

      <div className="mt-6">
        <AdminTable
          head={['Client', 'Needs', 'Routed to', 'Status', 'Received']}
          empty="No enquiries yet."
        >
          {leads.map((l) => {
            const recips = l.recipients ?? [];
            const claimed = recips.filter((r) => r.claimed_at).length;
            return (
              <tr key={l.id}>
                <Td>
                  <span className="font-medium">{l.client_name}</span>
                  <span className="mt-0.5 block text-xs text-slate-400">
                    {l.client_email}
                    {l.client_phone ? ` · ${l.client_phone}` : ''}
                  </span>
                  {l.message && (
                    <span className="mt-1 block max-w-xs text-xs text-slate-500">
                      {l.message.slice(0, 120)}
                      {l.message.length > 120 ? '…' : ''}
                    </span>
                  )}
                </Td>
                <Td muted>
                  {l.service_needed}
                  <span className="mt-0.5 block text-xs">
                    {l.town ? `${l.town}, ${l.location}` : l.location}
                  </span>
                </Td>
                <Td num>
                  {recips.length === 0 ? (
                    <Pill tone="bad">Nobody</Pill>
                  ) : (
                    <>
                      {recips.length}
                      <span className="mt-0.5 block text-xs text-slate-400">
                        {claimed} claimed
                      </span>
                    </>
                  )}
                </Td>
                <Td>
                  <Pill tone={TONE[l.status] ?? 'neutral'}>{l.status}</Pill>
                </Td>
                <Td num muted>
                  {formatDate(l.created_at)}
                </Td>
              </tr>
            );
          })}
        </AdminTable>
      </div>
    </div>
  );
}
