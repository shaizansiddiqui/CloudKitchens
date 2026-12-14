"use server";

import { redirect } from "next/navigation";
import { accountSession, catalogueAccess, SupabaseError, supabase } from "./catalogue/data";
import { readFulfillment } from "./fulfillment/data";
import { isOfferId } from "./meals/data";

const field = (data: FormData, name: string) => String(data.get(name) ?? "").trim();

async function write(path: string, endpoint: string, method: string, body?: object, admin = false, preference = "return=minimal") {
  const access = path === "/profile" ? await accountSession() : await catalogueAccess();
  if (!access) redirect("/sign-in?next=" + encodeURIComponent(path));
  if (admin && (!("admin" in access) || !access.admin)) redirect(path);
  try {
    await supabase("/rest/v1/" + endpoint, access.token, {
      method,
      headers: { "Content-Type": "application/json", Prefer: method === "POST" ? preference + ",missing=default" : preference },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    redirect(path + "?error=write");
  }
  redirect(path + "?saved=1");
}

export async function saveProfile(data: FormData) {
  await write("/profile", "customer_profiles?on_conflict=user_id", "POST", {
    display_name: field(data, "display_name"),
  }, false, "resolution=merge-duplicates,return=minimal");
}

export async function addAddress(data: FormData) {
  const postalCode = field(data, "postal_code");
  await write("/profile", "customer_addresses", "POST", {
    ...(postalCode ? { postal_code: postalCode } : {}),
    accommodation: field(data, "accommodation"),
    label: field(data, "label"),
    details: field(data, "details"),
  });
}

export async function removeAddress(id: string) {
  if (!isOfferId(id)) redirect("/profile");
  await write("/profile", "customer_addresses?id=eq." + id, "DELETE");
}

export async function toggleFavourite(offerId: string, saved: boolean) {
  if (!isOfferId(offerId)) redirect("/favourites");
  await write("/favourites", saved ? "favourites?offer_id=eq." + offerId : "favourites", saved ? "DELETE" : "POST",
    saved ? undefined : { offer_id: offerId }, false, "resolution=ignore-duplicates,return=minimal");
}

export async function submitPartner(_previous: string, data: FormData): Promise<string> {
  const access = await catalogueAccess();
  if (!access) redirect("/sign-in?next=/partner");
  if (access.admin) redirect("/admin/partners");

  const name = field(data, "kitchen_name");
  const locality = field(data, "locality");
  const registration = field(data, "registration_number");
  const expiry = field(data, "registration_expiry");
  if (!name || name.length > 100) return "Enter a kitchen name of up to 100 characters.";
  if (!["Dodhpur", "Sir Syed Nagar"].includes(locality)) return "Choose a service locality.";
  if (registration && !/^[0-9]{14}$/.test(registration)) return "Enter a 14-digit FSSAI number or leave it blank.";
  if (expiry && !registration) return "Enter the FSSAI number for this expiry date or clear the date.";

  const options = readFulfillment(data);
  if (options.some(option => !option.start || !option.end || option.start >= option.end)) {
    return "Each pickup or delivery window must end after it starts.";
  }
  try {
    await supabase("/rest/v1/partner_applications", access.token, {
      method: "POST",
      headers: { "Content-Type": "application/json", Prefer: "return=minimal,missing=default" },
      body: JSON.stringify({
        kitchen_name: name, locality, registration_number: registration || null,
        registration_expiry: expiry || null, fulfillment: options.length ? options : null,
      }),
    });
  } catch (error) {
    if (error instanceof SupabaseError && error.code === "23505") redirect("/partner");
    if (error instanceof SupabaseError && error.code === "23514") {
      return "Check your kitchen details, service windows, charges and PIN codes.";
    }
    return "We couldn’t confirm submission. Check your applications before trying again.";
  }
  redirect("/partner");
}

export async function reviewPartner(id: string, approved: boolean) {
  if (!isOfferId(id)) redirect("/admin/partners");
  await write("/admin/partners", "rpc/review_partner_application", "POST", { application_id: id, approved }, true);
}

export async function saveFeatures(data: FormData) {
  await write("/admin/partners", "marketplace_features?singleton=eq.true", "PATCH", {
    mode: field(data, "mode"), list_meal_plans: data.has("list_meal_plans"),
  }, true);
}

export async function createPlan(data: FormData) {
  const kitchenId = field(data, "kitchen_id");
  const price = field(data, "price");
  if (!isOfferId(kitchenId) || !/^\d{1,7}(\.\d{1,2})?$/.test(price)) redirect("/kitchen/plans?error=write");
  await write("/kitchen/plans", "meal_plans", "POST", {
    kitchen_id: kitchenId, name: field(data, "name"), cadence: field(data, "cadence"),
    meals: Number(field(data, "meals")), price_paise: Math.round(Number(price) * 100),
    window_description: field(data, "window_description"), sample_menu: field(data, "sample_menu"),
    fulfillment: field(data, "fulfillment"), policy: field(data, "policy"),
  });
}

export async function publishPlan(id: string, published: boolean) {
  if (!isOfferId(id)) redirect("/admin/partners");
  await write("/admin/partners", "meal_plans?id=eq." + id, "PATCH", { published }, true);
}

export async function saveKitchenContact(data: FormData) {
  const kitchenId = field(data, "kitchen_id");
  const phone = field(data, "phone");
  if (!isOfferId(kitchenId) || !/^91[6-9]\d{9}$/.test(phone)) redirect("/admin/partners?error=write");
  await write("/admin/partners", "kitchen_contacts?on_conflict=kitchen_id", "POST",
    { kitchen_id: kitchenId, phone, whatsapp: data.has("whatsapp") }, true, "resolution=merge-duplicates,return=minimal");
}

export async function removeKitchenContact(kitchenId: string) {
  if (!isOfferId(kitchenId)) redirect("/admin/partners");
  await write("/admin/partners", "kitchen_contacts?kitchen_id=eq." + kitchenId, "DELETE", undefined, true);
}

export async function recordKitchenContact(kitchenId: string, channel: "phone" | "whatsapp") {
  if (!isOfferId(kitchenId) || !["phone", "whatsapp"].includes(channel)) return;
  const access = await catalogueAccess();
  if (!access) return;
  await supabase("/rest/v1/rpc/record_kitchen_contact", access.token, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ target_kitchen: kitchenId, contact_channel: channel }),
  }).catch(() => null);
}

export async function saveKitchenFulfillment(id: string, data: FormData) {
  if (!isOfferId(id)) redirect("/kitchen");
  await write("/kitchen/fulfillment/" + id, "rpc/save_fulfillment", "POST", {
    target_kitchen: id, options: readFulfillment(data),
  });
}
