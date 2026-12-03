"use server";

import { revalidatePath } from "next/cache";
import { catalogueAccess, SupabaseError, supabase } from "../../catalogue/data";
import { isOfferId } from "../../meals/data";

export async function configurePilot(_: string, form: FormData) {
  const access = await catalogueAccess();
  if (!access?.admin) return "Marketplace admin access is required.";

  const enabled = form.get("enabled") === "on";
  const limit = Number(form.get("daily_limit"));
  const offers = [...new Set(form.getAll("offer_id"))];
  if (!Number.isInteger(limit) || limit < 1 || limit > 10000) {
    return "Enter a daily order limit from 1 to 10,000.";
  }
  if (offers.length > 100 || (enabled && offers.length === 0)
    || offers.some(id => typeof id !== "string" || !isOfferId(id))) {
    return "Select one to 100 published offers to enable the pilot.";
  }

  try {
    await supabase("/rest/v1/rpc/configure_pilot", access.token, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: enabled, daily_limit: limit, selected_offers: offers }),
    });
  } catch (error) {
    if (error instanceof SupabaseError) {
      if (error.code === "22023") return "An offer has closed or is no longer published. Reload and choose current offers.";
      if (error.code === "CK003") return "Choose offers that share one daily pickup window.";
    }
    return "Pilot settings could not be saved. Try again.";
  }
  revalidatePath("/admin/pilot");
  return "";
}
