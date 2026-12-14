"use server";

import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { mealFulfillment } from "../fulfillment/options";
import { isOfferId, liveBookingEnabled, loadPublicOffer } from "../meals/data";

export async function selectMeal(id: string, data: FormData) {
  if (!isOfferId(id)) redirect("/explore");
  const [{ offer, now }, enabled] = await Promise.all([loadPublicOffer(id), liveBookingEnabled()]);
  const quantity = Number(data.get("quantity") ?? 1);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) redirect("/cart?error=quantity");
  if (!enabled || !offer || offer.price_paise === null || offer.servings_remaining < quantity || Date.parse(offer.booking_cutoff_at) <= now) {
    redirect(`/meals/${id}?error=This%20offer%20is%20unavailable%20for%20preorder.`);
  }
  const fulfillment = String(data.get("preferred_fulfillment") ?? "");
  const { options: services } = await mealFulfillment(id);
  if (!services.length || (fulfillment && !services.some(option => option.kind === fulfillment))) {
    redirect(`/meals/${id}?error=${encodeURIComponent("Choose an available fulfillment option.")}`);
  }
  const jar = await cookies();
  const previous = jar.get("ck_cart")?.value;
  if (previous && previous !== id && (data.get("replace") !== "yes" || data.get("previous_offer") !== previous)) {
    redirect(`/meals/${id}?error=${encodeURIComponent("Your cart already has a meal. Confirm replacement to continue.")}`);
  }
  const options = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge: 86400 };
  const oldKey = jar.get("ck_cart_key")?.value;
  const oldService = jar.get("ck_cart_fulfillment")?.value;
  const service = fulfillment || (previous === id && services.some(item => item.kind === oldService) ? oldService : undefined);
  const unchanged = previous === id && jar.get("ck_cart_quantity")?.value === String(quantity) && oldService === service;
  jar.set("ck_cart_key", unchanged && oldKey && isOfferId(oldKey) ? oldKey : randomUUID(), options);
  if (service) jar.set("ck_cart_fulfillment", service, options);
  else jar.delete("ck_cart_fulfillment");
  jar.set("ck_cart", id, options);
  jar.set("ck_cart_quantity", String(quantity), options);
  redirect("/cart");
}

export async function clearCart() {
  const jar = await cookies();
  for (const name of ["ck_cart", "ck_cart_quantity", "ck_cart_key", "ck_cart_fulfillment"]) jar.delete(name);
  redirect("/cart");
}
