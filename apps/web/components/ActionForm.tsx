'use client';
import { useActionState, type ReactNode } from 'react';
import { useFormStatus } from 'react-dom';
import type { FormState } from '@/lib/actions';

/** A form bound to a server action that shows its error or success message. */
export function ActionForm({
  action, children, className = 'stack', submit, pending = 'Working…', secondary,
}: {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  children?: ReactNode;
  className?: string;
  submit: string;
  pending?: string;
  secondary?: boolean;
}) {
  const [state, formAction] = useActionState(action, undefined);
  return (
    <form action={formAction} className={className}>
      {children}
      <Submit label={submit} pending={pending} secondary={secondary} />
      {state?.error && <p className="error" role="alert">{state.error}</p>}
      {state?.ok && <p className="ok">{state.ok}</p>}
    </form>
  );
}

function Submit({ label, pending, secondary }: { label: string; pending: string; secondary?: boolean }) {
  const { pending: busy } = useFormStatus();
  return (
    <div>
      <button type="submit" disabled={busy} className={secondary ? 'secondary' : undefined}>
        {busy ? pending : label}
      </button>
    </div>
  );
}
