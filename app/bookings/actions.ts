"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { catalogueAccess, SupabaseError, supabase } from "../catalogue/data";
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
  terms: { price: number; fee: number; location: string; start: string; end: string; cutoff: string; quantity?: number },
  data: FormData,
) {
  if (!isOfferId(offerId) || !isOfferId(retryKey)) redirect("/");
  const checkout = data.get("source") === "checkout";
  const path = checkout ? "/checkout" : `/meals/${offerId}`;
  const access = await catalogueAccess();
  if (!access) redirect(`${path}?error=Sign%20in%20to%20request%20a%20booking.`);
  const name = data.get("handoff_name");
  const result = await bookingRpc("request_booking_quantity", access.token, {
    target_offer: offerId,
    retry_key: retryKey,
    pickup_name: typeof name === "string" ? name : null,
    expected_price: terms.price,
    expected_fee: terms.fee,
    expected_location: terms.location,
    expected_start: terms.start,
    expected_end: terms.end,
    expected_cutoff: terms.cutoff,
    requested_quantity: terms.quantity ?? 1,
  });
  if ("error" in result) {
    redirect(`${path}?key=${retryKey}&error=${encodeURIComponent(result.error)}`);
  }
  if (checkout) {
    const jar = await cookies();
    if (jar.get("ck_cart")?.value === offerId && (!jar.has("ck_cart_key") || jar.get("ck_cart_key")?.value === retryKey)) {
      for (const name of ["ck_cart", "ck_cart_key", "ck_cart_quantity"]) jar.delete(name);
    }
  }
  redirect(`/bookings/${result.id}`);
}

export async function changeBooking(
  bookingId: string, status: string, source: "student" | "kitchen", data: FormData,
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
  redirect(path);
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
