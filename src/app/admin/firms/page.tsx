import type { Metadata } from 'next';
import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { createServiceClient } from '@/lib/supabase/server';
import { AdminTable, Td, Pill } from '@/components/admin/table';
import { setFirmPublished } from '../actions';

export const metadata: Metadata = {
  title: 'Firms',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

type Row = {
  id: string;
  name: string;
  slug: string | null;
  location: string;
  town: string | null;
  website: string | null;
  owner_id: string | null;
  is_published: boolean;
  created_at: string;
};

export default async function AdminFirmsPage() {
  await requireAdmin();
  const supabase = createServiceClient();

  const { data } = await supabase
    .from('firms')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(500);

  const firms = (data as Row[]) ?? [];

  return (
    <div>
      <h1 className="font-display text-2xl font-extrabold tracking-tight text-navy-900">
        Firms
      </h1>
      <p className="mt-1 text-sm leading-relaxed text-slate-500">
        Firms created by approving a claim. The 1,068-name ICPAK register lives
        in <code>src/data/firms.ts</code> and is not stored here — a firm only
        gets a row, and a page, once it is claimed.
      </p>

      <div className="mt-6">
        <AdminTable
          head={['Firm', 'Location', 'Owner', 'Status', '']}
          empty="No firms yet. Approve a claim to create the first one."
        >
          {firms.map((f) => (
            <tr key={f.id}>
              <Td>
                <span className="font-medium">{f.name}</span>
                {f.slug && (
                  <Link
                    href={`/firms/${f.slug}`}
                    className="mt-0.5 block text-xs text-slate-400 hover:underline"
                  >
                    /firms/{f.slug}
                  </Link>
                )}
              </Td>
              <Td muted>
                {f.town ? `${f.town}, ${f.location}` : f.location}
              </Td>
              <Td muted>{f.owner_id ? 'Claimed' : 'Unowned'}</Td>
              <Td>
                {f.is_published ? (
                  <Pill tone="good">Live</Pill>
                ) : (
                  <Pill tone="neutral">Hidden</Pill>
                )}
              </Td>
              <Td>
                <form action={setFirmPublished}>
                  <input type="hidden" name="id" value={f.id} />
                  <input
                    type="hidden"
                    name="next"
                    value={String(!f.is_published)}
                  />
                  <button
                    type="submit"
                    className="whitespace-nowrap text-xs font-semibold text-slate-500 hover:text-navy-900"
                  >
                    {f.is_published ? 'Hide' : 'Publish'}
                  </button>
                </form>
              </Td>
            </tr>
          ))}
        </AdminTable>
      </div>
    </div>
  );
}
