import type { Metadata } from 'next';
import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { createServiceClient } from '@/lib/supabase/server';
import { AdminTable, Td, Pill } from '@/components/admin/table';
import { formatDate, daysUntil } from '@/lib/pricing';
import { setJobPublished, setJobFeatured, extendJob } from '../actions';

export const metadata: Metadata = {
  title: 'Jobs',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

type Row = {
  id: string;
  title: string;
  slug: string | null;
  location: string;
  direct_employer: string | null;
  applications_count: number;
  is_published: boolean;
  is_featured: boolean;
  expires_at: string;
  created_at: string;
  firm: { name: string } | null;
};

export default async function AdminJobsPage() {
  await requireAdmin();
  const supabase = createServiceClient();

  const { data } = await supabase
    .from('job_postings')
    .select('*, firm:firms(name)')
    .order('created_at', { ascending: false })
    .limit(300);

  const jobs = (data as Row[]) ?? [];

  return (
    <div>
      <h1 className="font-display text-2xl font-extrabold tracking-tight text-navy-900">
        Jobs
      </h1>
      <p className="mt-1 text-sm leading-relaxed text-slate-500">
        Every listing, expired included. A job leaves the public board when it is
        unpublished <em>or</em> its end date passes, so extending a lapsed one
        brings it straight back.
      </p>

      <div className="mt-6">
        <AdminTable
          head={['Role', 'Employer', 'Apps', 'Expires', 'Status', '']}
          empty="No jobs posted yet."
        >
          {jobs.map((j) => {
            const expired = new Date(j.expires_at) <= new Date();
            const left = daysUntil(j.expires_at);
            return (
              <tr key={j.id}>
                <Td>
                  <span className="font-medium">{j.title}</span>
                  <Link
                    href={`/jobs/${j.slug ?? j.id}`}
                    className="mt-0.5 block text-xs text-slate-400 hover:underline"
                  >
                    {j.location}
                  </Link>
                </Td>
                <Td muted>{j.firm?.name ?? j.direct_employer ?? '—'}</Td>
                <Td num>{j.applications_count}</Td>
                <Td num muted>
                  {formatDate(j.expires_at)}
                  <span className="mt-0.5 block text-xs">
                    {expired ? 'lapsed' : `${left}d left`}
                  </span>
                </Td>
                <Td>
                  <div className="flex flex-col gap-1">
                    {!j.is_published ? (
                      <Pill tone="neutral">Unpublished</Pill>
                    ) : expired ? (
                      <Pill tone="warn">Expired</Pill>
                    ) : (
                      <Pill tone="good">Live</Pill>
                    )}
                    {j.is_featured && <Pill tone="warn">Featured</Pill>}
                  </div>
                </Td>
                <Td>
                  <div className="flex flex-col items-start gap-1.5">
                    <form action={setJobPublished}>
                      <input type="hidden" name="id" value={j.id} />
                      <input
                        type="hidden"
                        name="next"
                        value={String(!j.is_published)}
                      />
                      <button className="whitespace-nowrap text-xs font-semibold text-slate-500 hover:text-navy-900">
                        {j.is_published ? 'Unpublish' : 'Publish'}
                      </button>
                    </form>
                    <form action={setJobFeatured}>
                      <input type="hidden" name="id" value={j.id} />
                      <input
                        type="hidden"
                        name="next"
                        value={String(!j.is_featured)}
                      />
                      <button className="whitespace-nowrap text-xs font-semibold text-slate-500 hover:text-navy-900">
                        {j.is_featured ? 'Unfeature' : 'Feature'}
                      </button>
                    </form>
                    <form action={extendJob}>
                      <input type="hidden" name="id" value={j.id} />
                      <input type="hidden" name="days" value="30" />
                      <button className="whitespace-nowrap text-xs font-semibold text-slate-500 hover:text-navy-900">
                        +30 days
                      </button>
                    </form>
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
