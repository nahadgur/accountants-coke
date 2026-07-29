import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';

/**
 * Stat tile: label (sentence case, no trailing colon) + value.
 *
 * The value uses the font's default proportional figures deliberately —
 * `tabular-nums` gives every digit the width of a zero, which reads loose at
 * display sizes. Tabular figures are for columns that must align vertically,
 * so they live in AdminTable instead.
 *
 * `attention` marks a tile that needs someone to act. It ships an icon and the
 * word alongside the colour, never colour alone.
 */
export function StatTile({
  label,
  value,
  hint,
  href,
  icon: Icon,
  attention = false,
}: {
  label: string;
  value: number | string;
  hint?: string;
  href?: string;
  icon?: LucideIcon;
  attention?: boolean;
}) {
  const needsAction = attention && Number(value) > 0;

  const body = (
    <>
      <div className="flex items-center gap-2">
        {Icon && (
          <Icon
            className={`h-4 w-4 ${needsAction ? 'text-amber-600' : 'text-slate-400'}`}
          />
        )}
        <span className="text-sm font-medium text-slate-500">{label}</span>
      </div>
      <p className="mt-2 text-3xl font-semibold text-navy-900">{value}</p>
      {(hint || needsAction) && (
        <p
          className={`mt-1 text-xs ${needsAction ? 'font-medium text-amber-700' : 'text-slate-400'}`}
        >
          {needsAction ? 'Needs review' : hint}
        </p>
      )}
    </>
  );

  const base = `rounded-2xl border bg-white p-5 ${
    needsAction ? 'border-amber-300 bg-amber-50/40' : 'border-slate-200'
  }`;

  if (!href) return <div className={base}>{body}</div>;
  return (
    <Link href={href} className={`${base} block transition-colors hover:border-slate-300`}>
      {body}
    </Link>
  );
}
