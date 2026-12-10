"use client";

import type { ComponentProps } from "react";
import { useFormStatus } from "react-dom";

export function SubmitButton({ children, disabled, ...props }: ComponentProps<"button">) {
  const { pending, data } = useFormStatus();
  const submitting = pending && (!props.name || data.get(props.name) === String(props.value ?? ""));
  return <button type="submit" {...props} disabled={disabled || pending} aria-busy={submitting}>
    {submitting ? "Submitting…" : children}
  </button>;
}
