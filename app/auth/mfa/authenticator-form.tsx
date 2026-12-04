"use client";

import { useActionState } from "react";
import { SubmitButton } from "../../submit-button";
import { enrollAuthenticator, verifyAuthenticator } from "./actions";

export function AuthenticatorForm({ factors }: { factors: { id: string; friendly_name?: string }[] }) {
  const [enrollment, enroll] = useActionState(enrollAuthenticator, { id: "", secret: "", error: "" });
  const [error, verify] = useActionState(verifyAuthenticator, "");

  return <>
    {!factors.length && !enrollment.secret && <form action={enroll}>
      {enrollment.error && <p role="alert">{enrollment.error}</p>}
      <SubmitButton>Set up an authenticator</SubmitButton>
    </form>}
    {enrollment.secret && <p>Add Homefin to your authenticator app using this setup key <code>{enrollment.secret}</code>.</p>}
    {(factors.length > 0 || enrollment.id) && <form className="card" action={verify}>
      {enrollment.id
        ? <input type="hidden" name="factor" value={enrollment.id} />
        : <label>Authenticator<select name="factor">
          {factors.map((factor, index) => <option key={factor.id} value={factor.id}>{factor.friendly_name || `Authenticator ${index + 1}`}</option>)}
        </select></label>}
      <label>Six-digit code<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required /></label>
      {error && <p role="alert">{error}</p>}
      <SubmitButton>Verify authenticator</SubmitButton>
    </form>}
  </>;
}
