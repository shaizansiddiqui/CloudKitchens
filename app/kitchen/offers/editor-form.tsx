"use client";

import { useState, type FormEvent } from "react";
import { manageCatalogue } from "../../catalogue/actions";
import { formDateTime, OfferFields } from "../../catalogue/fields";
import type { Kitchen, Meal, Offer } from "../../catalogue/data";

const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });

export function OfferEditorForm({ kitchen, meals, offer, path }: {
  kitchen: Kitchen; meals: Meal[]; offer?: Offer; path: string;
}) {
  const [values, setValues] = useState({
    meal: offer?.meal.id ?? "", price: offer?.price_paise == null ? "" : String(offer.price_paise / 100),
    fee: String((offer?.fee_paise ?? 0) / 100), location: offer?.pickup_location ?? "",
    date: offer?.service_date ?? "",
    start: offer ? formDateTime(offer.pickup_starts_at).slice(11) : "",
    end: offer ? formDateTime(offer.pickup_ends_at).slice(11) : "",
    cutoff: offer ? formDateTime(offer.booking_cutoff_at) : "",
  });
  const [validatePickup, setValidatePickup] = useState(false);
  const pickupError = values.start && values.end && values.start >= values.end
    ? "Pickup must end after it starts."
    : values.date && values.start && values.cutoff && values.cutoff > `${values.date}T${values.start}`
      ? "Set the booking cutoff at or before pickup starts." : undefined;
  const meal = meals.find(item => item.id === values.meal);
  const total = values.price === "" ? "Price unavailable" : currency.format(Number(values.price) + Number(values.fee));

  function updatePreview(event: FormEvent<HTMLFormElement>) {
    const data = new FormData(event.currentTarget);
    const read = (name: string) => String(data.get(name) ?? "");
    setValues({
      meal: offer?.meal.id ?? read("meal_id"), price: read("price"), fee: read("fee"),
      location: read("pickup_location"), date: read("service_date"), start: read("pickup_start"),
      end: read("pickup_end"), cutoff: read("cutoff"),
    });
  }

  return (
    <div className="editor-layout">
      <form className="card editor-form" action={manageCatalogue} onChange={updatePreview} onSubmit={event => {
        setValidatePickup(true);
        if (pickupError) event.preventDefault();
      }}>
        <input type="hidden" name="workspace" value={path} />
        <input type="hidden" name="operation" value={offer ? "edit_draft" : "offer"} />
        <input type="hidden" name="kitchen_id" value={kitchen.id} />
        {offer && <input type="hidden" name="offer_id" value={offer.id} />}
        <h2>Meal</h2>
        {offer ? <p>{offer.meal.name}</p> : <label>Meal<select name="meal_id" defaultValue="" required>
          <option value="" disabled>Select a meal</option>
          {meals.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>}
        <OfferFields offer={offer} sectioned total={total} pickupError={validatePickup ? pickupError : undefined} />
        <div className="booking-actions">
          <button name="intent" value="submit">Submit for approval</button>
          <button className="secondary-button" name="intent" value="draft">Save draft</button>
        </div>
      </form>
      <aside className="card offer-preview" aria-label="Student offer preview">
        <p className="preview-label">Student preview</p>
        <h2>{meal?.name ?? "Choose a meal"}</h2>
        <p>{kitchen.name} · {kitchen.locality}</p>
        <p className="preview-price">{total}</p>
        <p>{values.location || "Add the pickup location"}</p>
        {values.date && <p>{values.date}{values.start && values.end && ` · ${values.start}–${values.end} IST`}</p>}
        {values.cutoff && <p>Book by {values.cutoff.replace("T", " ")} IST</p>}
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
