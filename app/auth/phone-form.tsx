"use client";

import { useActionState } from "react";
import { SubmitButton } from "../submit-button";
import { phoneSignIn } from "./actions";

export function PhoneForm({ destination }: { destination: string }) {
  const [state, action] = useActionState(phoneSignIn.bind(null, destination), { phone: "", sent: false, error: "" });

  return <form className="auth-form" action={action}>
    {state.error && <p className="notice notice-error" role="alert">{state.error}</p>}
    {state.sent ? <>
      <input type="hidden" name="phone" value={state.phone} />
      <p role="status">Enter the SMS code sent to {state.phone}.</p>
      <label className="auth-field">SMS code<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6,10}" required /></label>
      <SubmitButton className="auth-submit" name="intent" value="verify">Verify code and continue</SubmitButton>
      <div className="auth-phone-actions">
        <SubmitButton className="secondary-button" name="intent" value="send" formNoValidate>Send another code</SubmitButton>
        <SubmitButton className="secondary-button" name="intent" value="change" formNoValidate>Change number</SubmitButton>
      </div>
    </> : <>
      <label className="auth-field">Mobile number<input name="phone" type="tel" autoComplete="tel" placeholder="+91 98765 43210" maxLength={25} required /></label>
      <SubmitButton className="auth-submit" name="intent" value="send">Send SMS code</SubmitButton>
    </>}
  </form>;
}
