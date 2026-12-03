"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { catalogueAccess, SupabaseError, supabase } from "../catalogue/data";
import { isOfferId } from "../meals/data";
import { ratingFields } from "./data";

export async function submitReview(bookingId: string, form: FormData) {
  if (!isOfferId(bookingId)) redirect("/bookings");
  const path = `/bookings/${bookingId}`;
  const access = await catalogueAccess();
  if (!access) redirect("/bookings");
  const ratings = Object.fromEntries(ratingFields.map(({ key }) => [key, Number(form.get(key))]));
  const comment = form.get("comment");
  let error: string | undefined;
  if (Object.values(ratings).some(rating => !Number.isInteger(rating) || rating < 1 || rating > 5)) {
    error = "Choose a rating from 1 to 5 for each category.";
  } else if (typeof comment !== "string" || comment.length > 1000) {
    error = "Use up to 1,000 characters for your comment.";
  } else {
    try {
      await supabase("/rest/v1/reviews", access.token, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ booking_id: bookingId, ...ratings, comment: comment.trim() || null }),
      });
    } catch (cause) {
      error = cause instanceof SupabaseError && cause.code === "23505"
        ? "You already reviewed this booking."
        : "The review could not be saved. You can only review your own collected booking.";
    }
  }
  if (!error) {
    revalidatePath(path);
    revalidatePath("/");
    revalidatePath("/meals/[id]", "page");
    revalidatePath("/admin");
  }
  redirect(error ? `${path}?error=${encodeURIComponent(error)}#review` : `${path}#review`);
}
