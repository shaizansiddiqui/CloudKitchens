"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { catalogueAccess, supabase } from "../catalogue/data";
import { isOfferId } from "../meals/data";
import { supportCategories } from "./data";

export async function toggleKitchenSuspension(kitchenId: string, suspended: boolean) {
  const access = await catalogueAccess();
  if (!access?.admin || !isOfferId(kitchenId)) redirect("/admin");

  try {
    const rows = await supabase<{ id: string }[]>(`/rest/v1/kitchens?id=eq.${kitchenId}&select=id`, access.token, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Prefer: "return=representation" },
      body: JSON.stringify({ suspended }),
    });
    if (rows.length !== 1) throw new Error("Kitchen unavailable");
  } catch {
    fail("/admin#kitchens", suspended ? "The kitchen could not be suspended." : "The kitchen could not be reactivated.");
  }
  revalidatePath("/admin");
  revalidatePath("/kitchen");
  revalidatePath("/partner");
  revalidatePath("/explore");
  revalidatePath("/kitchens");
  revalidatePath("/");
  redirect("/admin#kitchens");
}

function fail(path: string, message: string) {
  redirect(`${path}${path.includes("?") ? "&" : "?"}error=${encodeURIComponent(message)}`);
}

export async function moderateReview(id: string, hidden: boolean) {
  const access = await catalogueAccess();
  if (!access?.admin || !isOfferId(id)) redirect("/admin");

  try {
    const rows = await supabase<{ id: string }[]>(`/rest/v1/reviews?id=eq.${id}&select=id`, access.token, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Prefer: "return=representation" },
      body: JSON.stringify({ hidden }),
    });
    if (rows.length !== 1) throw new Error("Review unavailable");
  } catch {
    fail("/admin", "The review could not be updated.");
  }
  revalidatePath("/admin");
  revalidatePath("/");
  revalidatePath("/meals/[id]", "page");
  redirect("/admin#moderation");
}

export async function saveSupportCase(filterBooking: string | null, caseId: string | null, form: FormData) {
  const access = await catalogueAccess();
  if (!access?.admin) redirect("/admin");
  const path = filterBooking && isOfferId(filterBooking) ? `/admin?booking=${filterBooking}` : "/admin";
  const bookingId = form.get("booking_id");
  const category = form.get("category");
  const details = form.get("details");
  const resolving = form.get("operation") === "resolve";
  if (caseId !== null && !isOfferId(caseId)) fail(path, "Select a valid support case.");
  if (caseId === null && (typeof bookingId !== "string" || !isOfferId(bookingId))) {
    fail(path, "Enter a valid booking ID.");
  }
  if (typeof category !== "string" || !Object.hasOwn(supportCategories, category)
    || typeof details !== "string" || !details.trim() || details.length > 2000) {
    fail(path, "Choose a category and enter up to 2,000 characters of case details.");
  }

  try {
    const payload = {
      category,
      details: typeof details === "string" ? details.trim() : "",
      ...(caseId ? {} : { booking_id: bookingId }),
      ...(resolving && caseId ? { resolved_at: new Date().toISOString() } : {}),
    };
    const rows = await supabase<{ id: string }[]>(
      `/rest/v1/support_cases?select=id${caseId ? `&id=eq.${caseId}&resolved_at=is.null` : ""}`, access.token, {
        method: caseId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify(payload),
      },
    );
    if (rows.length !== 1) throw new Error("Case unavailable");
  } catch {
    fail(path, "The case could not be saved. Check the booking ID and whether the case is still open.");
  }
  revalidatePath("/admin");
  redirect(`${path}#support`);
}
