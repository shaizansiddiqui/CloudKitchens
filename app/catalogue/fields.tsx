import type { Meal, Offer } from "./data";

export function MealFields({ meal }: { meal?: Meal }) {
  return (
    <>
      <label>Meal name<input name="name" defaultValue={meal?.name} required /></label>
      <label>Contents<textarea name="contents" defaultValue={meal?.contents} required /></label>
      <label>Portion<input name="portion" defaultValue={meal?.portion} required /></label>
      <label>Dietary information<textarea name="dietary_notes" defaultValue={meal?.dietary_notes ?? ""} /></label>
      <label>Allergens<textarea name="allergen_notes" defaultValue={meal?.allergen_notes ?? ""} /></label>
    </>
  );
}

const localDateTime = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
export const formDateTime = (date: string) => localDateTime.format(new Date(date)).replace(" ", "T");

export function OfferFields({ offer, sectioned, total, pickupError }: { offer?: Offer; sectioned?: boolean; total?: string; pickupError?: string }) {
  return (
    <>
      {sectioned && <h2>Price and capacity</h2>}
      <label>{sectioned ? "Meal price in ₹ (leave blank if unknown)" : "Meal price in ₹"}
        <input name="price" type="number" min="0" step="0.01" defaultValue={offer?.price_paise == null ? "" : offer.price_paise / 100} />
      </label>
      <label>Fee in ₹<input name="fee" type="number" min="0" step="0.01" defaultValue={(offer?.fee_paise ?? 0) / 100} required /></label>
      {sectioned && <p><strong>Total price</strong> · {total}</p>}
      <label>Capacity<input name="capacity" type="number" min="0" step="1" defaultValue={offer?.capacity} required /></label>
      {sectioned && <h2>Pickup</h2>}
      <label>Service date (IST)<input name="service_date" type="date" defaultValue={offer?.service_date} required /></label>
      <label>Pickup starts (IST)
        <input name="pickup_start" type="time" defaultValue={offer && formDateTime(offer.pickup_starts_at).slice(11)} required />
      </label>
      <label>Pickup ends (IST)
        <input name="pickup_end" aria-describedby={pickupError ? "pickup-error" : undefined} type="time" defaultValue={offer && formDateTime(offer.pickup_ends_at).slice(11)} required />
      </label>
      <label>Booking cutoff (IST)
        <input name="cutoff" aria-describedby={pickupError ? "pickup-error" : undefined} type="datetime-local" defaultValue={offer && formDateTime(offer.booking_cutoff_at)} required />
      </label>
      {pickupError && <p id="pickup-error" className="notice notice-error" role="alert">{pickupError}</p>}
      <label>Pickup location and instructions<textarea name="pickup_location" defaultValue={offer?.pickup_location} required /></label>
      <label>
        {offer?.photo_url ? "Replace meal photo from your device" : "Upload meal photo from your device"}
        <input name="photo" type="file" accept="image/jpeg,image/png,image/webp" />
        <small>{offer?.photo_url ? "Leave blank to keep the current photo. " : ""}Choose a JPEG, PNG or WebP from your device, up to 5 MB. No photo URL is needed.</small>
      </label>
    </>
  );
}

