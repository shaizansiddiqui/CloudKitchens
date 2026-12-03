import type { PilotSettings } from "./settings-form";
import { money, pickupDate, pickupTime, supabase } from "../../catalogue/data";
import { loadPublicOffers } from "../../meals/data";

export type PilotReport = Record<"requested" | "accepted" | "decision_count" | "collected" | "cancelled" | "on_time" | "collecting_customers" | "repeat_customers", number> & {
  average_collected_total_paise: number | null;
};

const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", dateStyle: "short" });
const dayPattern = /^\d{4}-\d{2}-\d{2}$/;

export function pilotRange(start?: string, end?: string) {
  const now = Date.now();
  const first = start ?? dayFormat.format(new Date(now - 29 * 86400000));
  const last = end ?? dayFormat.format(new Date(now));
  if (!dayPattern.test(first) || !dayPattern.test(last)) return null;
  const beginDate = Date.parse(first);
  const endDate = Date.parse(last);
  if (!Number.isFinite(beginDate) || !Number.isFinite(endDate)
    || new Date(beginDate).toISOString().slice(0, 10) !== first
    || new Date(endDate).toISOString().slice(0, 10) !== last
    || endDate < beginDate || endDate - beginDate > 366 * 86400000) return null;
  return { start: first, end: last };
}

export function loadPilotReport(token: string, range: NonNullable<ReturnType<typeof pilotRange>>) {
  const query = new URLSearchParams({ start_day: range.start, end_day: range.end });
  return supabase<PilotReport>("/rest/v1/rpc/pilot_summary?" + query, token);
}

export async function loadPilotControls(token: string) {
  const [[settings], { offers, now }] = await Promise.all([
    supabase<PilotSettings[]>("/rest/v1/pilot_configuration?select=enabled,daily_order_limit,offer_ids&singleton=eq.true", token),
    loadPublicOffers(),
  ]);
  if (!settings) throw new Error("Pilot settings unavailable");
  return {
    settings,
    offers: offers.filter(offer => Date.parse(offer.booking_cutoff_at) > now).map(offer => ({
      id: offer.id,
      title: offer.meal.name + " · " + offer.kitchen.name,
      details: [
        pickupDate.format(new Date(offer.pickup_starts_at)) + "–" + pickupTime.format(new Date(offer.pickup_ends_at)),
        offer.pickup_location,
        offer.total_paise === null ? null : money.format(offer.total_paise / 100) + " per serving",
      ].filter(Boolean).join(" · "),
    })),
  };
}
