'use client';

import { useActionState, useState } from 'react';
import { CheckCircle2, XCircle, AlertCircle } from 'lucide-react';
import { approveClaim, rejectClaim, type ReviewState } from './actions';
import { KENYAN_CITIES } from '@/lib/types';

const idle: ReviewState = { status: 'idle' };

export type ClaimRowData = {
  id: string;
  firm_name: string;
  firm_slug: string | null;
  claimant_name: string;
  claimant_role: string | null;
  claimant_email: string;
  claimant_phone: string | null;
  message: string | null;
  status: string;
  created_at: string;
  review_note: string | null;
};

function Field({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  return (
    <div>
      <dt className="text-xs font-medium text-slate-400">{label}</dt>
      <dd className="mt-0.5 text-sm text-navy-900">{value}</dd>
    </div>
  );
}

export function ClaimRow({ claim }: { claim: ClaimRowData }) {
  const [approveState, approve, approving] = useActionState(approveClaim, idle);
  const [rejectState, reject, rejecting] = useActionState(rejectClaim, idle);
  const [confirmReject, setConfirmReject] = useState(false);

  const state =
    approveState.status !== 'idle' ? approveState : rejectState;
  const busy = approving || rejecting;
  const settled = state.status === 'success';

  return (
    <li className="rounded-2xl border border-slate-200 bg-white p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-navy-900">
            {claim.firm_name}
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Submitted {new Date(claim.created_at).toLocaleDateString('en-GB')}
            {claim.firm_slug ? ` · ${claim.firm_slug}` : ' · not matched to a register slug'}
          </p>
        </div>
        {claim.status !== 'pending' && (
          <span
            className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
              claim.status === 'approved'
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-slate-100 text-slate-500'
            }`}
          >
            {claim.status}
          </span>
        )}
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
        <Field label="Claimant" value={claim.claimant_name} />
        <Field label="Role" value={claim.claimant_role} />
        <Field label="Email" value={claim.claimant_email} />
        <Field label="Phone" value={claim.claimant_phone} />
      </dl>

      {claim.message && (
        <p className="mt-4 rounded-lg bg-slate-50 p-3 text-sm leading-relaxed text-slate-600">
          {claim.message}
        </p>
      )}

      {claim.review_note && (
        <p className="mt-3 text-xs text-slate-400">Note: {claim.review_note}</p>
      )}

      {state.status !== 'idle' && (
        <p
          className={`mt-4 flex items-start gap-2 rounded-lg p-3 text-sm ${
            state.status === 'success'
              ? 'bg-emerald-50 text-emerald-800'
              : 'bg-rose-50 text-rose-800'
          }`}
        >
          {state.status === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          {state.message}
        </p>
      )}

      {claim.status === 'pending' && !settled && (
        <div className="mt-5 border-t border-slate-100 pt-5">
          <form action={approve} className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="claim_id" value={claim.id} />
            <label className="text-xs font-medium text-slate-500">
              Location
              <select
                name="location"
                required
                defaultValue="Nairobi"
                className="mt-1 block rounded-lg border border-slate-200 px-3 py-2 text-sm text-navy-900"
              >
                {KENYAN_CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium text-slate-500">
              Town (optional)
              <input
                name="town"
                className="mt-1 block rounded-lg border border-slate-200 px-3 py-2 text-sm text-navy-900"
                placeholder="Westlands"
              />
            </label>
            <label className="text-xs font-medium text-slate-500">
              Website (optional)
              <input
                name="website"
                type="url"
                className="mt-1 block rounded-lg border border-slate-200 px-3 py-2 text-sm text-navy-900"
                placeholder="https://"
              />
            </label>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-gold-500 px-4 py-2 text-sm font-semibold text-navy-900 disabled:opacity-50"
            >
              {approving ? 'Approving…' : 'Approve + invite'}
            </button>
          </form>

          <form action={reject} className="mt-3 flex flex-wrap items-end gap-3">
            <input type="hidden" name="claim_id" value={claim.id} />
            {confirmReject ? (
              <>
                <label className="flex-1 text-xs font-medium text-slate-500">
                  Reason (internal, not emailed)
                  <input
                    name="review_note"
                    className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-navy-900"
                    placeholder="Name does not match the register"
                  />
                </label>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 px-4 py-2 text-sm font-semibold text-rose-700 disabled:opacity-50"
                >
                  <XCircle className="h-4 w-4" />
                  {rejecting ? 'Rejecting…' : 'Confirm reject'}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReject(true)}
                className="text-sm font-medium text-slate-400 hover:text-rose-600"
              >
                Reject this claim
              </button>
            )}
          </form>
        </div>
      )}
    </li>
  );
}
