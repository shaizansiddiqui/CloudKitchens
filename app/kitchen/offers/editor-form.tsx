"use client";

import { useActionState, useState, type FormEvent } from "react";
import { fulfillmentLabels, type KitchenOption } from "../../fulfillment/data";
import { FulfillmentPreview } from "../../fulfillment/fields";
import { submitOffer } from "../../catalogue/actions";
import { formDateTime, OfferFields } from "../../catalogue/fields";
import type { Kitchen, Meal, Offer } from "../../catalogue/data";
import { SubmitButton } from "../../submit-button";

const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });

export function OfferEditorForm({ kitchen, meals, offer, path, fulfillment, initialMeal = "" }: {
  kitchen: Kitchen; meals: Meal[]; offer?: Offer; path: string; fulfillment: KitchenOption[]; initialMeal?: string;
}) {
  const [error, action, pending] = useActionState(submitOffer, "");
  const [values, setValues] = useState({
    meal: offer?.meal.id ?? initialMeal, price: offer?.price_paise == null ? "" : String(offer.price_paise / 100),
    fee: String((offer?.fee_paise ?? 0) / 100), location: offer?.pickup_location ?? "",
    date: offer?.service_date ?? "",
    start: offer ? formDateTime(offer.pickup_starts_at).slice(11) : "",
    end: offer ? formDateTime(offer.pickup_ends_at).slice(11) : "",
  });
  const [kinds, setKinds] = useState(offer?.fulfillment_kinds ?? []);
  const [validatePickup, setValidatePickup] = useState(false);
  const pickupError = values.start && values.end && values.start >= values.end
    ? "Pickup must end after it starts." : undefined;
  const meal = meals.find(item => item.id === values.meal);
  const total = values.price === "" ? "Price unavailable" : currency.format(Number(values.price) + Number(values.fee));

  function updatePreview(event: FormEvent<HTMLFormElement>) {
    const data = new FormData(event.currentTarget);
    const read = (name: string) => String(data.get(name) ?? "");
    setKinds(fulfillment.filter(option => data.getAll("fulfillment_kind").includes(option.kind)).map(option => option.kind));
    setValues({
      meal: offer?.meal.id ?? read("meal_id"), price: read("price"), fee: read("fee"),
      location: read("pickup_location"), date: read("service_date"), start: read("pickup_start"),
      end: read("pickup_end"),
    });
  }

  return (
    <div className="editor-layout">
      <form className="card editor-form" action={action} onChange={updatePreview} onSubmit={event => {
        setValidatePickup(true);
        if (pickupError) event.preventDefault();
      }}>
        <input type="hidden" name="workspace" value={path} />
        <input type="hidden" name="operation" value={offer ? offer.status === "draft" ? "edit_draft" : "edit_offer" : "offer"} />
        <input type="hidden" name="kitchen_id" value={kitchen.id} />
        <input type="hidden" name="preserve" value="yes" />
        {offer && <input type="hidden" name="offer_id" value={offer.id} />}
        {error && <p className="notice notice-error" role="alert">{error}</p>}
        <h2>Meal</h2>
        {offer ? <p>{offer.meal.name}</p> : <label>Meal<select name="meal_id" defaultValue={initialMeal} required>
          <option value="" disabled>Select a meal</option>
          {meals.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>}
        <OfferFields offer={offer} sectioned total={total} pickupError={validatePickup ? pickupError : undefined} />
        {fulfillment.length > 0 && <fieldset>
          <legend>Fulfillment for this meal</legend>
          <input type="hidden" name="configure_fulfillment" value="yes" />
          <p>Select the services available for this meal. Leave all unchecked to offer every configured service. Keep any private residential address out of the public pickup point.</p>
          {offer?.status === "published" && <p className="notice" role="status">Saving these changes returns the offer to admin review and removes it from the student catalogue until it is approved again.</p>}
          {fulfillment.map(option => <label className="inline-check" key={option.kind}>
            <input type="checkbox" name="fulfillment_kind" value={option.kind} defaultChecked={kinds.includes(option.kind)} />
            {fulfillmentLabels[option.kind]}
          </label>)}
        </fieldset>}
        <div className="booking-actions">
          {!offer || offer.status === "draft" ? <>
            <SubmitButton name="intent" value="submit" disabled={pending}>Submit for approval</SubmitButton>
            <SubmitButton className="secondary-button" name="intent" value="draft" disabled={pending}>Save draft</SubmitButton>
          </> : <SubmitButton disabled={pending}>
            {offer.status === "published" ? "Submit changes for approval" : "Save changes"}
          </SubmitButton>}
        </div>
      </form>
      <aside className="card offer-preview" aria-label="Student offer preview">
        <p className="preview-label">Student preview</p>
        <h2>{meal?.name ?? "Choose a meal"}</h2>
        <p>{kitchen.name} · {kitchen.locality}</p>
        {fulfillment.length > 0 ? <>
          <p className="preview-price">{values.price ? currency.format(Number(values.price)) : "Price unavailable"} per serving</p>
          <FulfillmentPreview options={fulfillment.filter(option => !kinds.length || kinds.includes(option.kind))} />
        </> : <>
          <p className="preview-price">{total}</p>
          <p>{values.location || "Add the pickup location"}</p>
          {values.date && <p>{values.date}{values.start && values.end && ` · ${values.start}–${values.end} IST`}</p>}
        </>}
        {meal && <dl className="offer-details">
          <div><dt>What’s included</dt><dd>{meal.contents}</dd></div>
          <div><dt>Portion</dt><dd>{meal.portion}</dd></div>
          <div><dt>Dietary information</dt><dd>{meal.dietary_notes || "Unknown"}</dd></div>
          <div><dt>Allergens</dt><dd>{meal.allergen_notes || "Unknown"}</dd></div>
        </dl>}
      </aside>
    </div>
  );
}
