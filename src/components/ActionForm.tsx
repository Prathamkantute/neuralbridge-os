"use client";

import { startTransition, useActionState, useEffect, useRef } from "react";
import type { ActionState } from "@/app/actions";

type Props = {
  action: (state: ActionState, fd: FormData) => Promise<ActionState>;
  children: React.ReactNode;
  submit: string;
  pending?: string;
  variant?: "ink" | "terra" | "ghost";
  className?: string;
  /** Clear the form after a successful submit. */
  resetOnOk?: boolean;
  /** Ask before submitting. */
  confirm?: string;
};

/** A form wired to a server action, showing the action's error or success message inline. */
export function ActionForm({ action, children, submit, pending, variant = "ink", className, resetOnOk, confirm }: Props) {
  const [state, formAction, isPending] = useActionState(action, undefined);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok && resetOnOk) ref.current?.reset();
  }, [state, resetOnOk]);
  const btn = variant === "terra" ? "btn btn-terra" : variant === "ghost" ? "btn btn-ghost" : "btn";
  return (
    <form
      ref={ref}
      className={className ?? "space-y-3"}
      // Submitting manually (not via the action prop) stops React from clearing every field,
      // so a validation error never wipes what was typed.
      onSubmit={(e) => {
        e.preventDefault();
        if (confirm && !window.confirm(confirm)) return;
        const fd = new FormData(e.currentTarget);
        startTransition(() => formAction(fd));
      }}
    >
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className={btn} disabled={isPending}>
          {isPending ? pending ?? "Working..." : submit}
        </button>
        {state?.error && (
          <p role="alert" className="rounded bg-bad-bg px-3 py-1.5 text-sm text-bad">
            {state.error}
          </p>
        )}
        {state?.ok && !isPending && <p className="text-sm text-ok">{state.ok}</p>}
      </div>
    </form>
  );
}
