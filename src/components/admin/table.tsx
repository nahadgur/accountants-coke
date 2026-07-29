import type { ReactNode } from 'react';

/**
 * Minimal table primitives shared by the admin lists.
 *
 * Numeric cells opt into `tabular-nums` via the `num` prop: figures that sit in
 * a column must align vertically, which is the one place tabular figures are
 * the right call (standalone stat values use proportional — see StatTile).
 *
 * Every table scrolls inside its own container so a wide row never makes the
 * page scroll sideways on mobile.
 */
export function AdminTable({
  head,
  children,
  empty,
}: {
  head: string[];
  children: ReactNode;
  empty?: string;
}) {
  const hasRows = Array.isArray(children) ? children.length > 0 : !!children;

  if (!hasRows) {
    return (
      <p className="rounded-2xl border border-dashed border-slate-200 p-10 text-center text-sm text-slate-400">
        {empty ?? 'Nothing here yet.'}
      </p>
    );
  }

  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead>
          <tr className="border-b border-slate-100">
            {head.map((h) => (
              <th
                key={h}
                className="px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-400"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
    </div>
  );
}

export function Td({
  children,
  num = false,
  muted = false,
}: {
  children: ReactNode;
  num?: boolean;
  muted?: boolean;
}) {
  return (
    <td
      className={`px-4 py-3 align-top ${num ? 'tabular-nums' : ''} ${
        muted ? 'text-slate-400' : 'text-navy-900'
      }`}
    >
      {children}
    </td>
  );
}

const PILL: Record<string, string> = {
  good: 'bg-emerald-50 text-emerald-700',
  warn: 'bg-amber-50 text-amber-700',
  bad: 'bg-rose-50 text-rose-700',
  neutral: 'bg-slate-100 text-slate-500',
};

/** Status pill. Always carries its own word, so state never reads as colour alone. */
export function Pill({
  tone = 'neutral',
  children,
}: {
  tone?: keyof typeof PILL;
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${PILL[tone]}`}
    >
      {children}
    </span>
  );
}
