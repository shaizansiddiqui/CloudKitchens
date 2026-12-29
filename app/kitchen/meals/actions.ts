"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { catalogueAccess, SupabaseError, supabase } from "../../catalogue/data";
import { deliveryEnabled } from "../../fulfillment/options";
import { isOfferId } from "../../meals/data";

class FormError extends Error {}

function text(data: FormData, name: string, required = true) {
  const value = data.get(name);
  const result = typeof value === "string" ? value.trim() : "";
  if (required && !result) throw new FormError("Fill in all required fields.");
  return result;
}

function paise(data: FormData, name: string) {
  const raw = text(data, name, false);
  if (!raw) return null;
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(raw)) throw new FormError("Enter prices in rupees with up to two decimal places.");
  const [rupees, fraction = ""] = raw.split(".");
  const value = Number(rupees) * 100 + Number(fraction.padEnd(2, "0"));
  if (value > 2147483647) throw new FormError("Enter a smaller amount.");
  return value;
}

function whole(data: FormData, name: string) {
  const raw = text(data, name, false);
  if (!raw) return null;
  if (!/^\d+$/.test(raw)) throw new FormError("Enter a whole number.");
  const value = Number(raw);
  if (value > 2147483647) throw new FormError("Enter a smaller number.");
  return value;
}

function timeValue(value: string, label: string) {
  if (!value) return null;
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) throw new FormError(`Enter a valid ${label}.`);
  return value;
}

async function rpc<T>(name: string, token: string, body: object) {
  return supabase<T>(`/rest/v1/rpc/${name}`, token, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function mealPhotoPath(url: string | null | undefined) {
  if (!url) return null;
  try {
    const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!base) return null;
    const parsed = new URL(url);
    if (parsed.origin !== new URL(base).origin) return null;
    const prefix = "/storage/v1/object/public/offer-photos/";
    if (!parsed.pathname.startsWith(prefix)) return null;
    const key = decodeURIComponent(parsed.pathname.slice(prefix.length));
    if (!key || key.includes("..") || !/^[A-Za-z0-9._/-]+$/.test(key)) return null;
    return `/storage/v1/object/offer-photos/${key.split("/").map(encodeURIComponent).join("/")}`;
  } catch { return null; }
}

async function maybeUploadMealPhoto(data: FormData, access: { id: string; token: string }, kitchenId: string, existing?: string | null) {
  const photo = data.get("photo");
  if (!(photo instanceof File) || photo.size === 0) return { photo_url: existing ?? undefined, uploaded: false as const, uploadPath: undefined, oldPath: undefined as string | null | undefined };
  if (photo.size > 5 * 1024 * 1024) throw new FormError("Choose a photo no larger than 5 MB.");
  const signature = Buffer.from(await photo.slice(0, 12).arrayBuffer());
  const extension = signature.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ? "jpeg"
    : signature.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? "png"
      : signature.toString("ascii", 0, 4) === "RIFF" && signature.toString("ascii", 8, 12) === "WEBP" ? "webp" : null;
  if (!extension) throw new FormError("Choose a JPEG, PNG or WebP image.");
  const key = `${kitchenId}/${access.id}/${randomUUID()}.${extension}`;
  const photoUrl = new URL(`/storage/v1/object/public/offer-photos/${key}`, process.env.NEXT_PUBLIC_SUPABASE_URL).href;
  const uploadPath = `/storage/v1/object/offer-photos/${key}`;
  await supabase(uploadPath, access.token, {
    method: "POST",
    headers: { "Content-Type": `image/${extension}`, "x-upsert": "false" },
    body: photo,
  });
  return { photo_url: photoUrl, uploaded: true as const, uploadPath, oldPath: mealPhotoPath(existing) };
}

function revalidateMeals() {
  revalidatePath("/kitchen/meals");
  revalidatePath("/catalogue");
  revalidatePath("/kitchen/offers");
  revalidatePath("/explore");
  revalidatePath("/");
  revalidatePath("/meals/[id]", "page");
  revalidatePath("/admin/meals");
}

export async function saveMasterMeal(_previous: string, data: FormData) {
  const access = await catalogueAccess();
  if (!access || (!access.admin && !access.kitchens.length)) return "Sign in with a kitchen staff or admin account.";
  const kitchenId = text(data, "kitchen_id");
  if (!isOfferId(kitchenId)) return "Select a valid kitchen.";
  if (!access.admin && !access.kitchens.includes(kitchenId)) return "Select an assigned kitchen.";
  const mealIdRaw = text(data, "meal_id", false);
  const mealId = mealIdRaw ? (isOfferId(mealIdRaw) ? mealIdRaw : "") : null;
  if (mealIdRaw && !mealId) return "This meal is unavailable.";

  try {
    const existingPhoto = text(data, "existing_photo", false) || null;
    const photo = await maybeUploadMealPhoto(data, access, kitchenId, existingPhoto);
    const defaultKinds = data.getAll("fulfillment_kind").map(String).filter(Boolean);
    const submit = data.get("intent") === "submit";
    const details = {
      name: text(data, "name"),
      contents: text(data, "contents"),
      portion: text(data, "portion"),
      description: text(data, "description", false) || "",
      dietary_notes: text(data, "dietary_notes", false) || null,
      allergen_notes: text(data, "allergen_notes", false) || null,
      vegetarian: data.get("vegetarian") === "yes",
      course: text(data, "course", false) || "dinner",
      default_price_paise: paise(data, "default_price"),
      compare_at_paise: paise(data, "compare_at_price"),
      default_fee_paise: paise(data, "default_fee") ?? 0,
      default_capacity: whole(data, "default_capacity") ?? 0,
      default_pickup_location: text(data, "default_pickup_location", false) || "",
      default_pickup_start: timeValue(text(data, "default_pickup_start", false), "pickup start time") ?? "19:00",
      default_pickup_end: timeValue(text(data, "default_pickup_end", false), "pickup end time") ?? "22:00",
      default_booking_cutoff: timeValue(text(data, "default_booking_cutoff", false), "order cutoff time") ?? "18:30",
      default_booking_opens: timeValue(text(data, "default_booking_opens", false), "order opening time"),
      ...(photo.photo_url !== undefined ? { photo_url: photo.photo_url } : {}),
      ...(data.has("configure_fulfillment") ? { default_fulfillment_kinds: defaultKinds } : {}),
    };
    if ((details.default_pickup_start as string) >= (details.default_pickup_end as string)) {
      return "Pickup must end after it starts.";
    }
    if ((details.default_booking_cutoff as string) > (details.default_pickup_start as string)) {
      return "The order cutoff must be at or before pickup starts.";
    }
    const result = await rpc<{ id?: string; status?: string; error?: string; revision_pending?: boolean }>(
      "save_master_meal",
      access.token,
      { target_kitchen: kitchenId, target_meal: mealId, details, submit },
    );
    if (result?.error) return result.error;
    if (photo.uploaded && photo.oldPath && photo.oldPath !== mealPhotoPath(photo.photo_url)) {
      await supabase(photo.oldPath, access.token, { method: "DELETE" }).catch(() => {});
    }
    revalidateMeals();
    if (submit) redirect(`/kitchen/meals?notice=${encodeURIComponent("Meal submitted for admin approval.")}`);
    redirect(`/kitchen/meals?notice=${encodeURIComponent(result?.revision_pending ? "Changes saved. Some changes need admin approval before they replace the live meal details." : "Meal saved.")}`);
  } catch (error) {
    if (error instanceof FormError) return error.message;
    if (error instanceof SupabaseError) return "The meal could not be saved. Check your access and inputs, then try again.";
    throw error;
  }
}

export async function publishMealToday(mealId: string) {
  const access = await catalogueAccess();
  if (!access) return redirect("/sign-in?next=/kitchen/meals");
  if (!isOfferId(mealId)) return redirect("/kitchen/meals?error=This+meal+is+unavailable.");
  try {
    const result = await rpc<{ id?: string; state?: string; error?: string; code?: string }>(
      "publish_approved_meal", access.token, { allow_delivery: deliveryEnabled(), target_meal: mealId, service_day: null, overrides: null, save_as_defaults: false },
    );
    if (result?.error) {
      if (result.code === "cutoff_passed") {
        redirect(`/kitchen/meals/${mealId}/edit?error=${encodeURIComponent(result.error)}`);
      }
      redirect(`/kitchen/meals?error=${encodeURIComponent(result.error)}`);
    }
    revalidateMeals();
    const message = result?.state === "scheduled"
      ? "Meal scheduled for today using your saved details."
      : "Your meal has been published successfully using your saved details.";
    redirect(`/kitchen/meals?notice=${encodeURIComponent(message)}`);
  } catch (error) {
    if (error instanceof SupabaseError) redirect("/kitchen/meals?error=The+meal+could+not+be+published.+Try+again.");
    throw error;
  }
}


export async function publishMealWithOverrides(_previous: string, data: FormData) {
  const access = await catalogueAccess();
  if (!access) return redirect("/sign-in?next=/kitchen/meals");
  const mealId = text(data, "meal_id");
  if (!isOfferId(mealId)) return "This meal is unavailable.";
  try {
    const overrides = {
      price_paise: paise(data, "price"),
      fee_paise: paise(data, "fee") ?? 0,
      capacity: whole(data, "capacity"),
      pickup_location: text(data, "pickup_location"),
      pickup_start: timeValue(text(data, "pickup_start"), "pickup start time"),
      pickup_end: timeValue(text(data, "pickup_end"), "pickup end time"),
      booking_cutoff: timeValue(text(data, "booking_cutoff"), "order cutoff time"),
      booking_opens: timeValue(text(data, "booking_opens", false), "order opening time"),
    };
    const saveAsDefaults = data.get("save_as_defaults") === "yes";
    const result = await rpc<{ id?: string; state?: string; error?: string; code?: string }>(
      "publish_approved_meal", access.token, { allow_delivery: deliveryEnabled(), target_meal: mealId, service_day: null, overrides, save_as_defaults: saveAsDefaults },
    );
    if (result?.error) return result.error;
    revalidateMeals();
    const message = result?.state === "scheduled"
      ? "Meal scheduled for today with your selected details."
      : "Your meal has been published successfully.";
    redirect(`/kitchen/meals?notice=${encodeURIComponent(message + (saveAsDefaults ? " Defaults updated." : ""))}`);
  } catch (error) {
    if (error instanceof FormError) return error.message;
    if (error instanceof SupabaseError) return "The meal could not be published. Check the details and try again.";
    throw error;
  }
}
export async function publishMealsToday(mealIds: string[]) {
  const access = await catalogueAccess();
  if (!access) return redirect("/sign-in?next=/kitchen/meals");
  const ids = mealIds.filter(isOfferId);
  if (!ids.length) redirect("/kitchen/meals?error=Select+at+least+one+approved+meal.");
  try {
    const result = await rpc<{ published?: unknown[]; failed?: { error: string }[]; error?: string }>(
      "publish_approved_meals", access.token, { allow_delivery: deliveryEnabled(), target_meals: ids, service_day: null },
    );
    if (result?.error) redirect(`/kitchen/meals?error=${encodeURIComponent(result.error)}`);
    revalidateMeals();
    const ok = result?.published?.length ?? 0;
    const bad = result?.failed ?? [];
    if (bad.length && ok) redirect(`/kitchen/meals?notice=${encodeURIComponent(`${ok} meal(s) published. ${bad.length} could not be published: ${bad[0].error}`)}`);
    if (bad.length) redirect(`/kitchen/meals?error=${encodeURIComponent(bad[0].error)}`);
    redirect(`/kitchen/meals?notice=${encodeURIComponent(`${ok} meal(s) published using saved details.`)}`);
  } catch (error) {
    if (error instanceof SupabaseError) redirect("/kitchen/meals?error=The+selected+meals+could+not+be+published.");
    throw error;
  }
}

export async function setMealSales(offerId: string, paused: boolean) {
  const access = await catalogueAccess();
  if (!access) return redirect("/sign-in?next=/kitchen/meals");
  if (!isOfferId(offerId)) redirect("/kitchen/meals?error=This+meal+is+unavailable.");
  try {
    const result = await rpc<{ error?: string }>("set_daily_sales", access.token, { allow_delivery: deliveryEnabled(), target_offer: offerId, paused });
    if (result?.error) redirect(`/kitchen/meals?error=${encodeURIComponent(result.error)}`);
    revalidateMeals();
    redirect(`/kitchen/meals?notice=${encodeURIComponent(paused ? "Sales paused. Existing confirmed orders are unchanged." : "Sales resumed using the same day's remaining servings.")}`);
  } catch (error) {
    if (error instanceof SupabaseError) redirect("/kitchen/meals?error=The+meal+status+could+not+be+updated.");
    throw error;
  }
}

export async function archiveMeal(mealId: string) {
  const access = await catalogueAccess();
  if (!access) return redirect("/sign-in?next=/kitchen/meals");
  if (!isOfferId(mealId)) redirect("/kitchen/meals?error=This+meal+is+unavailable.");
  const result = await rpc<{ error?: string }>("archive_master_meal", access.token, { target_meal: mealId }).catch(() => ({ error: "The meal could not be archived." }));
  if (result?.error) redirect(`/kitchen/meals?error=${encodeURIComponent(result.error)}`);
  revalidateMeals();
  redirect("/kitchen/meals?notice=Meal+archived.");
}

export async function duplicateMeal(mealId: string) {
  const access = await catalogueAccess();
  if (!access) return redirect("/sign-in?next=/kitchen/meals");
  if (!isOfferId(mealId)) redirect("/kitchen/meals?error=This+meal+is+unavailable.");
  const result = await rpc<{ id?: string; error?: string }>("duplicate_master_meal", access.token, { target_meal: mealId }).catch(() => ({ error: "The meal could not be duplicated." } as { id?: string; error?: string }));
  if (result?.error) redirect(`/kitchen/meals?error=${encodeURIComponent(result.error)}`);
  revalidateMeals();
  if (!result?.id) redirect("/kitchen/meals?error=The+meal+could+not+be+duplicated.");
  redirect(`/kitchen/meals/${result.id}/edit?notice=${encodeURIComponent("Meal duplicated. Review it, then submit for approval.")}`);
}

export async function reviewMeal(mealId: string, decision: string, form: FormData) {
  const access = await catalogueAccess();
  if (!access?.admin || !isOfferId(mealId)) redirect("/admin/meals");
  const reason = text(form, "reason", false) || null;
  const result = await rpc<{ error?: string }>("review_master_meal", access.token, { target_meal: mealId, decision, reason }).catch(() => ({ error: "The meal could not be updated." }));
  if (result?.error) redirect(`/admin/meals?error=${encodeURIComponent(result.error)}`);
  revalidateMeals();
  redirect(`/admin/meals?notice=${encodeURIComponent("Meal updated.")}`);
}
