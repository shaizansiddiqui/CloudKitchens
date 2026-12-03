"use client";

import { useActionState, useState } from "react";
import { SubmitButton } from "../../submit-button";
import { configurePilot } from "./actions";

export type PilotSettings = { enabled: boolean; daily_order_limit: number; offer_ids: string[] };

export type PilotOffer = { id: string; title: string; details: string };

export function PilotSettingsForm({ settings, offers }: { settings: PilotSettings; offers: PilotOffer[] }) {
  const [error, save, pending] = useActionState(configurePilot, "");
  const [enabled, setEnabled] = useState(settings.enabled);
  const [limit, setLimit] = useState(String(settings.daily_order_limit));
  const [selected, setSelected] = useState(settings.offer_ids);
  return <form className="card pilot-settings" action={save}>
    <h2>Pilot booking controls</h2>
    <p>Choose offers that share the same daily pickup window. Each offer supplies the kitchen, pickup point and price.</p>
    <p role={error ? "alert" : "status"}>{error || (settings.enabled ? "Pilot restrictions are active." : "Pilot restrictions are off.")}</p>
    <fieldset disabled={pending}>
      <label className="pilot-choice"><input type="checkbox" name="enabled" checked={enabled} onChange={event => setEnabled(event.target.checked)} /> Enable pilot restrictions</label>
      <label>Daily order limit per pickup date (IST)
        <input type="number" name="daily_limit" min="1" max="10000" required value={limit} onChange={event => setLimit(event.target.value)} aria-describedby="pilot-cap-description" />
      </label>
      <p id="pilot-cap-description">Every booking counts toward its pickup date, including cancellations. Kitchen confirmation still applies.</p>
    </fieldset>
    <fieldset disabled={pending}>
      <legend>Eligible offers</legend>
      {offers.length === 0 && <p>Publish an offer with an open booking cutoff to include it here.</p>}
      {offers.map(offer => <label className="pilot-choice" key={offer.id}>
        <input type="checkbox" name="offer_id" value={offer.id} checked={selected.includes(offer.id)}
          onChange={event => setSelected(event.target.checked ? [...selected, offer.id] : selected.filter(id => id !== offer.id))} />
        <span><strong>{offer.title}</strong><br />{offer.details}</span>
      </label>)}
    </fieldset>
    <SubmitButton>Save pilot controls</SubmitButton>
  </form>;
}
