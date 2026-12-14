"use client";

import { useActionState, useState } from "react";
import { saveMasterMeal } from "./actions";
import type { Kitchen } from "../../catalogue/data";
import { fulfillmentLabels, type KitchenOption } from "../../fulfillment/data";
import { SubmitButton } from "../../submit-button";

type MealRecord = {
  id?: string; name?: string; contents?: string; portion?: string; description?: string | null;
  dietary_notes?: string | null; allergen_notes?: string | null; vegetarian?: boolean; course?: string;
  photo_url?: string | null; default_price_paise?: number | null; compare_at_paise?: number | null;
  default_fee_paise?: number; default_capacity?: number; default_pickup_location?: string;
  default_pickup_start?: string; default_pickup_end?: string; default_booking_cutoff?: string;
  default_booking_opens?: string | null; default_fulfillment_kinds?: string[] | null;
};

function rupees(paise: number | null | undefined) {
  return paise == null ? "" : String(paise / 100);
}
function t(value: string | null | undefined, fallback: string) {
  return value ? value.slice(0, 5) : fallback;
}

export function MealForm({ kitchen, kitchens, fulfillment, meal }: {
  kitchen: Kitchen; kitchens: Kitchen[]; fulfillment: KitchenOption[]; meal?: MealRecord;
}) {
  const [error, action] = useActionState(saveMasterMeal, "");
  const [kitchenId, setKitchenId] = useState(kitchen.id);
  const kinds = meal?.default_fulfillment_kinds ?? fulfillment.map(option => option.kind);
  return (
    <form action={action} className="form">
      {error && <p className="notice notice-error" role="alert">{error}</p>}
      <input type="hidden" name="meal_id" value={meal?.id ?? ""} />
      <input type="hidden" name="existing_photo" value={meal?.photo_url ?? ""} />
      <input type="hidden" name="configure_fulfillment" value="1" />
      <label>Kitchen<select name="kitchen_id" value={kitchenId} onChange={e => setKitchenId(e.target.value)}>{kitchens.map(k => <option key={k.id} value={k.id}>{k.name}</option>)}</select></label>

      <h2>Meal details</h2>
      <label>Meal name<input name="name" required maxLength={120} defaultValue={meal?.name ?? ""} placeholder="Dal tadka, rice and roti" /></label>
      <label>Meal type<select name="course" defaultValue={meal?.course ?? "dinner"}>
        <option value="breakfast">Breakfast</option><option value="lunch">Lunch</option><option value="dinner">Dinner</option><option value="snacks">Snacks</option>
      </select></label>
      <label>Contents<textarea name="contents" required maxLength={500} defaultValue={meal?.contents ?? ""} placeholder="What is included" /></label>
      <label>Portion<input name="portion" required maxLength={120} defaultValue={meal?.portion ?? ""} placeholder="Serves 1" /></label>
      <label>Description (optional)<textarea name="description" maxLength={500} defaultValue={meal?.description ?? ""} /></label>
      <label>Dietary notes (optional)<input name="dietary_notes" maxLength={200} defaultValue={meal?.dietary_notes ?? ""} /></label>
      <label>Allergen notes (optional)<input name="allergen_notes" maxLength={200} defaultValue={meal?.allergen_notes ?? ""} /></label>
      <label><input type="checkbox" name="vegetarian" value="yes" defaultChecked={meal?.vegetarian ?? false} /> Vegetarian</label>
      <label>Meal photo<input name="photo" type="file" accept="image/jpeg,image/png,image/webp" /></label>

      <h2>Saved default selling details</h2>
      <p className="catalogue-helper">These are reused by “Make Live Today”. You can still adjust today’s details before publishing.</p>
      <label>Meal price (₹)<input name="default_price" type="number" min="0" step="0.01" defaultValue={rupees(meal?.default_price_paise)} required /></label>
      <label>Service/platform fee (₹)<input name="default_fee" type="number" min="0" step="0.01" defaultValue={rupees(meal?.default_fee_paise ?? 0)} /></label>
      <label>Compare-at price (₹, optional)<input name="compare_at_price" type="number" min="0" step="0.01" defaultValue={rupees(meal?.compare_at_paise)} /></label>
      <label>Default quantity available<input name="default_capacity" type="number" min="1" step="1" defaultValue={meal?.default_capacity || 10} required /></label>
      <label>Pickup point / location<input name="default_pickup_location" required maxLength={200} defaultValue={meal?.default_pickup_location ?? ""} /></label>
      <label>Pickup starts (IST)<input name="default_pickup_start" type="time" required defaultValue={t(meal?.default_pickup_start, "19:00")} /></label>
      <label>Pickup ends (IST)<input name="default_pickup_end" type="time" required defaultValue={t(meal?.default_pickup_end, "22:00")} /></label>
      <label>Order cutoff (IST)<input name="default_booking_cutoff" type="time" required defaultValue={t(meal?.default_booking_cutoff, "18:30")} /></label>
      <label>Order opens (IST, optional)<input name="default_booking_opens" type="time" defaultValue={t(meal?.default_booking_opens, "")} /></label>

      {fulfillment.length > 0 && <fieldset>
        <legend>Default fulfillment options</legend>
        {fulfillment.map(option => <label key={option.kind}><input type="checkbox" name="fulfillment_kind" value={option.kind} defaultChecked={kinds.includes(option.kind)} /> {fulfillmentLabels[option.kind]}{option.label ? ` — ${option.label}` : ""}</label>)}
      </fieldset>}

      <div className="booking-actions">
        <SubmitButton name="intent" value="save">Save meal</SubmitButton>
        <SubmitButton name="intent" value="submit" className="secondary-button">Save & submit for approval</SubmitButton>
      </div>
      <p className="catalogue-helper">After the first approval, day-to-day publishing does not need admin approval.</p>
    </form>
  );
}
