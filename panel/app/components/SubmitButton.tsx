"use client";
import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";
export function SubmitButton({ name, value, className, children }: {
    name?: string;
    value?: string;
    className?: string;
    children: ReactNode;
}) {
    const { pending, data } = useFormStatus();
    const mine = pending && (!name || data?.get(name) === value);
    return (<button name={name} value={value} className={className} disabled={pending} aria-busy={mine || undefined}>
      {mine ? "Saving…" : children}
    </button>);
}
