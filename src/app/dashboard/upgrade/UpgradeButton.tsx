'use client';

import { useActionState } from 'react';
import { AlertCircle } from 'lucide-react';
import { startCheckout, type CheckoutState } from './actions';
import { Button } from '@/components/ui/button';

export function UpgradeButton({ label }: { label: string }) {
  const [state, action, pending] = useActionState<CheckoutState, FormData>(
    startCheckout,
    undefined,
  );

  return (
    <form action={action} className="mt-6">
      <Button
        type="submit"
        variant="premium"
        className="w-full"
        disabled={pending}
      >
        {pending ? 'Opening secure checkout…' : label}
      </Button>

      <p className="mt-2 text-center text-xs text-slate-400">
        Pay with M-Pesa or card. One-off payment — nothing is taken automatically.
      </p>

      {state?.error && (
        <p className="mt-3 flex items-start gap-2 rounded-lg bg-rose-50 p-3 text-sm text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          {state.error}
        </p>
      )}
    </form>
  );
}
