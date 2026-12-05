"use client";

import { useState } from "react";
import { readFulfillment, configuredKinds, fulfillmentLabels, type ConfiguredKind, type KitchenOption } from "./data";

export function FulfillmentPreview({ options, admin = false }: { options: KitchenOption[]; admin?: boolean }) {
  const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
  return <ul>{options.map(option => <li key={option.kind}>
    <strong>{fulfillmentLabels[option.kind]}</strong> · {option.label || "Location"} · {currency.format(option.fee / 100)} per order
    {option.start && option.end && <span> · {option.start}–{option.end} IST</span>}
    {option.areas && <p>Delivery PIN codes {option.areas}</p>}
    {(option.publish || admin) && option.address && <p>{option.address}</p>}
    {option.kind === "residential" && !option.publish && <p>Exact address shared after confirmation.</p>}
    {(option.kind !== "residential" || option.publish || admin) && option.instructions && <p>{option.instructions}</p>}
  </li>)}</ul>;
}

export function FulfillmentFields({ options = [] }: { options?: KitchenOption[] }) {
  const [selected, setSelected] = useState<ConfiguredKind[]>(options.map(option => option.kind));
  const [preview, setPreview] = useState(options);
  return <fieldset onChange={event => {
    if (event.currentTarget.form) setPreview(readFulfillment(new FormData(event.currentTarget.form)));
  }}>
    <legend>Fulfillment services</legend>
    {configuredKinds.map(kind => {
      const option = options.find(item => item.kind === kind);
      const enabled = selected.includes(kind);
      return <fieldset key={kind}>
        <legend>{fulfillmentLabels[kind]}</legend>
        <label className="inline-check"><input type="checkbox" name={kind} checked={enabled}
          onChange={() => setSelected(enabled ? selected.filter(item => item !== kind) : [...selected, kind])} /> Offer {fulfillmentLabels[kind].toLowerCase()}</label>
        <fieldset disabled={!enabled} hidden={!enabled}>
          {kind !== "delivery" && <label>{kind === "counter" ? "Public pickup point" : "Neighborhood"}<input name={kind + "_label"} defaultValue={option?.label} maxLength={150} required={enabled} /></label>}
          {kind === "residential" && <>
            <label>Exact kitchen address<input name={kind + "_address"} defaultValue={option?.address} maxLength={300} required={enabled} /></label>
            <label className="inline-check"><input type="checkbox" name={kind + "_publish"} defaultChecked={option?.publish} /> Publish the exact address</label>
          </>}
          {kind === "delivery" && <label>Service PIN codes, separated by commas<input name={kind + "_areas"} defaultValue={option?.areas} pattern="[1-9][0-9]{5}(, *[1-9][0-9]{5})*" maxLength={320} required={enabled} /></label>}
          <label>Window starts (IST)<input type="time" name={kind + "_start"} defaultValue={option?.start} required={enabled} /></label>
          <label>Window ends (IST)<input type="time" name={kind + "_end"} defaultValue={option?.end} required={enabled} /></label>
          <label>Charge per order (₹)<input type="number" min="0" max="99999.99" step="0.01" name={kind + "_fee"} defaultValue={(option?.fee ?? 0) / 100} /></label>
          <label>{kind === "delivery" ? "Delivery instructions" : "Pickup instructions"}<textarea name={kind + "_instructions"} defaultValue={option?.instructions} maxLength={500} /></label>
        </fieldset>
      </fieldset>;
    })}
    <h3>Student preview</h3>
    {preview.length ? <FulfillmentPreview options={preview} /> : <p>Choose a service to preview its location, window, and charge.</p>}
  </fieldset>;
}
