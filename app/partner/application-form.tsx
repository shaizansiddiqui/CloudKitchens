"use client";

import { startTransition, useActionState } from "react";
import { FulfillmentFields } from "../fulfillment/fields";
import { submitPartner } from "../market-actions";

export function ApplicationForm() {
  const [error, action, pending] = useActionState(submitPartner, "");

  return <form className="card" action={action} onSubmit={event => {
    // Keep uncontrolled fields and the service preview intact on validation errors.
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => action(data));
  }}>
    <label>Kitchen name<input name="kitchen_name" required maxLength={100} /></label>
    <label>Service locality<select name="locality" required><option>Dodhpur</option><option>Sir Syed Nagar</option></select></label>
    <label>FSSAI registration or licence number, if available<input name="registration_number" inputMode="numeric" pattern="[0-9]{14}" maxLength={14} /></label>
    <label>Registration or licence expiry, if applicable<input name="registration_expiry" type="date" /></label>
    <details>
      <summary>Set pickup and delivery options (optional)</summary>
      <FulfillmentFields />
    </details>
    {error && <p className="notice notice-error" role="alert">{error}</p>}
    <button type="submit" disabled={pending} aria-busy={pending}>
      {pending ? "Submitting…" : "Submit application"}
    </button>
  </form>;
}
