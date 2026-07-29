import Link from 'next/link';
import {
  LayoutDashboard,
  ShieldCheck,
  Building2,
  Briefcase,
  Inbox,
  Users,
  ArrowLeft,
} from 'lucide-react';
import { requireAdmin } from '@/lib/auth';

const NAV = [
  { href: '/admin', label: 'Overview', icon: LayoutDashboard },
  { href: '/admin/claims', label: 'Claims', icon: ShieldCheck },
  { href: '/admin/firms', label: 'Firms', icon: Building2 },
  { href: '/admin/jobs', label: 'Jobs', icon: Briefcase },
  { href: '/admin/leads', label: 'Leads', icon: Inbox },
  { href: '/admin/members', label: 'Members', icon: Users },
];

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Guarded here and again in each page: a layout is not a security boundary
  // on its own, and every page below reads with the service client.
  await requireAdmin();

  return (
    <div className="shell grid grid-cols-1 gap-8 py-12 lg:grid-cols-[210px_1fr]">
      <aside className="lg:sticky lg:top-20 lg:self-start">
        <p className="px-3 pb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
          Admin
        </p>
        <nav className="space-y-1 rounded-xl border border-slate-200 bg-white p-3">
          {NAV.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className="flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-navy-900"
            >
              <Icon className="h-4 w-4" />
              {label}
            </Link>
          ))}
        </nav>
        <Link
          href="/dashboard"
          className="mt-3 flex items-center gap-2 px-3 text-xs font-medium text-slate-400 hover:text-navy-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to my dashboard
        </Link>
      </aside>

      <div className="min-w-0">{children}</div>
    </div>
  );
}
