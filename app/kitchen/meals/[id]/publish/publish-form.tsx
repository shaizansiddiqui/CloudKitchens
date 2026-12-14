"use client";

import { useActionState } from "react";
import { publishMealWithOverrides } from "../../actions";
import { SubmitButton } from "../../../../submit-button";

function rupees(paise: number | null | undefined) { return paise == null ? "" : String(paise / 100); }
function t(value: string | null | undefined) { return value ? value.slice(0, 5) : ""; }

type PublishMeal = {
  id: string; name: string; default_price_paise: number | null; default_fee_paise: number;
  default_capacity: number; default_pickup_location: string; default_pickup_start: string;
  default_pickup_end: string; default_booking_cutoff: string; default_booking_opens: string | null;
};

export function PublishTodayForm({ meal }: { meal: PublishMeal }) {
  const [error, action] = useActionState(publishMealWithOverrides, "");
  return (
    <form action={action} className="form">
      {error && <p className="notice notice-error" role="alert">{error}</p>}
      <input type="hidden" name="meal_id" value={meal.id} />
      <p><strong>{meal.name}</strong></p>
      <label>Meal price (₹)<input name="price" type="number" min="0" step="0.01" defaultValue={rupees(meal.default_price_paise)} required /></label>
      <label>Service/platform fee (₹)<input name="fee" type="number" min="0" step="0.01" defaultValue={rupees(meal.default_fee_paise ?? 0)} /></label>
      <label>Quantity available<input name="capacity" type="number" min="1" step="1" defaultValue={meal.default_capacity || 10} required /></label>
      <label>Pickup point / location<input name="pickup_location" required maxLength={200} defaultValue={meal.default_pickup_location ?? ""} /></label>
      <label>Pickup starts (IST)<input name="pickup_start" type="time" required defaultValue={t(meal.default_pickup_start)} /></label>
      <label>Pickup ends (IST)<input name="pickup_end" type="time" required defaultValue={t(meal.default_pickup_end)} /></label>
      <label>Order cutoff (IST)<input name="booking_cutoff" type="time" required defaultValue={t(meal.default_booking_cutoff)} /></label>
      <label>Order opens (IST, optional)<input name="booking_opens" type="time" defaultValue={t(meal.default_booking_opens)} /></label>
      <label><input type="checkbox" name="save_as_defaults" value="yes" /> Save these changes as my default settings</label>
      <div className="booking-actions">
        <SubmitButton>Publish for today</SubmitButton>
      </div>
    </form>
  );
}
