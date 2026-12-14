"use server";

import { checkoutAmounts, checkoutPayments } from "../payments/amount";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { catalogueAccess, SupabaseError, supabase } from "../catalogue/data";
import type { MealOption } from "../fulfillment/data";
import { deliveryEnabled } from "../fulfillment/options";
import { cashCollectionEnabled } from "../payments/data";
import { paymentFlags } from "../payments/flags";
import { isOfferId } from "../meals/data";

type BookingResult = { id: string };
type SupportResult = { received: true };

async function bookingRpc<T = BookingResult>(name: string, token: string, body: object): Promise<T | { error: string }> {
  try {
    return await supabase<T>(`/rest/v1/rpc/${name}`, token, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch (error) {
    if (error instanceof SupabaseError) {
      if (error.code === "CK001") return { error: "This offer is outside the current pilot." };
      if (error.code === "CK002") return { error: "The pickup day has reached its pilot order limit." };
      if (error.code === "CK004") return { error: "You can book up to 3 orders and 20 servings per pickup day." };
    }
    return { error: "The request could not be completed. Try again." };
  }
}

export async function requestBooking(
  offerId: string, retryKey: string,
  terms: { buyer: string; price: number; fee: number; location: string; start: string; end: string; cutoff: string; quantity?: number },
  options: MealOption[], data: FormData,
) {
  if (!isOfferId(offerId) || !isOfferId(retryKey)) redirect("/");
  const checkout = terms.quantity !== undefined;
  const path = checkout ? "/checkout" : `/meals/${offerId}`;
  const access = await catalogueAccess();
  if (!access) redirect(`${path}?error=Sign%20in%20to%20request%20a%20booking.`);
  if (access.id !== terms.buyer || access.admin || access.kitchens.length) {
    redirect(checkout ? "/cart?error=changed" : path);
  }
  const quantity = terms.quantity ?? 1;
  if (checkout) {
    const jar = await cookies();
    if (jar.get("ck_cart")?.value !== offerId || jar.get("ck_cart_key")?.value !== retryKey
      || jar.get("ck_cart_quantity")?.value !== String(quantity)) redirect("/cart?error=changed");
  }
  const name = String(data.get("handoff_name") ?? "").trim();
  if (!name || name.length > 100) redirect(path + "?error=" + encodeURIComponent("Enter a name of up to 100 characters."));
  const option = options.find(item => item.kind === (checkout ? data.get("fulfillment") : "legacy"));
  const payment = String(data.get("payment") ?? "handoff");
  const flags = paymentFlags();
  const unavailable = path + "?error=" + encodeURIComponent("Review the available fulfillment and payment options.");
  if (!option || (option.kind === "delivery" && !deliveryEnabled())) redirect(unavailable);
  const { total } = checkoutAmounts(terms.price, quantity, option);
  const methods = checkoutPayments(total, flags.online, total > 0 && await cashCollectionEnabled(), flags.qr || flags.testQr);
  if (total === 0 ? payment !== "handoff" : !methods.includes(payment)) redirect(unavailable);
  const address = option.kind === "delivery" ? String(data.get("saved_address") ?? "") : "";
  if (address && !isOfferId(address)) redirect(unavailable);
  const result = await bookingRpc("request_fulfilled_booking", access.token, {
    target_offer: offerId,
    retry_key: retryKey,
    pickup_name: name,
    expected_price: terms.price,
    expected_fee: terms.fee,
    expected_location: terms.location,
    expected_start: terms.start,
    expected_end: terms.end,
    expected_cutoff: terms.cutoff,
    requested_quantity: quantity,
    selected_kind: option.kind, selected_version: option.version, selected_fee: option.fee,
    selected_payment: payment, saved_address: isOfferId(address) ? address : null,
    new_address: data.get("new_address") || null, postal_code: data.get("postal_code") || null,
  });
  if ("error" in result) {
    redirect(`${path}?key=${retryKey}&error=${encodeURIComponent(result.error)}`);
  }
  if (checkout) {
    const jar = await cookies();
    if (jar.get("ck_cart")?.value === offerId && jar.get("ck_cart_key")?.value === retryKey) {
      for (const name of ["ck_cart", "ck_cart_key", "ck_cart_quantity", "ck_cart_fulfillment"]) jar.delete(name);
    }
  }
  redirect(`/bookings/${result.id}${payment === "online_now" ? "?pay=1" : ""}`);
}

export async function changeBooking(
  bookingId: string, status: string, source: "student" | "kitchen" | "order", data: FormData,
) {
  if (!isOfferId(bookingId)) redirect("/");
  const path = source === "kitchen" ? "/kitchen" : `/bookings/${bookingId}`;
  const access = await catalogueAccess();
  if (!access) redirect("/auth?next=" + encodeURIComponent(path));
  const reason = data.get("reason");
  const result = await bookingRpc("transition_booking", access.token, {
    target_booking: bookingId,
    next_status: status,
    transition_reason: typeof reason === "string" ? reason : null,
  });
  if ("error" in result) redirect(`${path}?error=${encodeURIComponent(result.error)}`);
  revalidatePath(path);
  if (source === "kitchen") revalidatePath(`/bookings/${bookingId}`);
  redirect(status === "arrived" ? `/bookings/${bookingId}#payment` : path);
}

export async function requestSupport(bookingId: string, data: FormData) {
  if (!isOfferId(bookingId)) redirect("/bookings");
  const path = "/bookings/" + bookingId;
  const access = await catalogueAccess();
  if (!access) redirect("/auth?next=" + encodeURIComponent(path));
  const category = data.get("category");
  const details = data.get("details");
  if (typeof category !== "string" || typeof details !== "string" || !details.trim() || details.length > 2000) {
    redirect(path + "?error=" + encodeURIComponent("Choose a category and enter up to 2,000 characters.") + "#support");
  }
  const result = await bookingRpc<SupportResult>("request_support", access.token, {
    target_booking: bookingId, case_category: category, case_details: details,
  });
  if ("error" in result) redirect(path + "?error=" + encodeURIComponent(result.error) + "#support");
  redirect(path + "?support=received#support");
}
