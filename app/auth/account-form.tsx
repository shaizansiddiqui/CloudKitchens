"use client";

import { useActionState } from "react";
import { SubmitButton } from "../submit-button";
import { manageAccount } from "./actions";
import { PasswordField } from "./password-field";

export function AccountForm({ mode, destination, submit }: {
  mode: string; destination: string; submit: string;
}) {
  const [state, action] = useActionState(manageAccount.bind(null, mode), { email: "", error: "" });
  const codeRequired = mode === "verify" || mode === "reset";
  const passwordRequired = mode === "signup" || mode === "reset";
  return (
    <form className="auth-form" action={action}>
      <input type="hidden" name="next" value={destination} />
      {state.error && <p className="notice notice-error" role="alert">{state.error}</p>}
      <label className="auth-field">Email address<input name="email" type="email" defaultValue={state.email} autoComplete="username" placeholder="you@example.com" maxLength={254} required /></label>
      {codeRequired && <label className="auth-field">Email code
        <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6,10}" required />
      </label>}
      {passwordRequired && <PasswordField label={mode === "reset" ? "New password" : "Password"} newPassword />}
      <SubmitButton className="auth-submit">{submit}</SubmitButton>
    </form>
  );
}
