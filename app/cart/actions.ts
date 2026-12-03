"use server";

import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isOfferId, liveBookingEnabled, loadPublicOffer } from "../meals/data";

export async function selectMeal(id: string, data: FormData) {
  if (!isOfferId(id)) redirect("/explore");
  const [{ offer, now }, enabled] = await Promise.all([loadPublicOffer(id), liveBookingEnabled()]);
  const quantity = Number(data.get("quantity") ?? 1);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) redirect("/cart?error=quantity");
  if (!enabled || !offer || offer.price_paise === null || offer.servings_remaining < quantity || Date.parse(offer.booking_cutoff_at) <= now) {
    redirect(`/meals/${id}?error=This%20offer%20is%20unavailable%20for%20preorder.`);
  }
  const jar = await cookies();
  const previous = jar.get("ck_cart")?.value;
  if (previous && previous !== id && (data.get("replace") !== "yes" || data.get("previous_offer") !== previous)) {
    redirect(`/meals/${id}?error=${encodeURIComponent("Your cart already has a meal. Confirm replacement to continue.")}`);
  }
  const options = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge: 86400 };
  if (jar.get("ck_cart")?.value !== id || jar.get("ck_cart_quantity")?.value !== String(quantity)) {
    jar.set("ck_cart_key", randomUUID(), options);
  }
  jar.set("ck_cart", id, options);
  jar.set("ck_cart_quantity", String(quantity), options);
  redirect("/cart");
}

export async function clearCart() {
  const jar = await cookies();
  for (const name of ["ck_cart", "ck_cart_quantity", "ck_cart_key"]) jar.delete(name);
  redirect("/cart");
}
