"use server";

import { authAttempt } from "../auth/rate-limit";
import { configuredKinds } from "../fulfillment/data";
import { isOfferId } from "../meals/data";
import { reviewPublication } from "./publication";
import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { accountUrl, authDestination } from "../auth/destination";
import { saveSession, type Session } from "../auth/session";
import { catalogueAccess, sessionCookie, SupabaseError, supabase } from "./data";

class FormError extends Error {}
class SavedWithoutPhotoError extends Error {}

function value(data: FormData, name: string, required = true) {
  const entry = data.get(name);
  const result = typeof entry === "string" ? entry.trim() : "";
  if (required && !result) throw new FormError("Fill in all required fields.");
  return result;
}

function id(data: FormData, name: string) {
  const result = value(data, name);
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(result)) {
    throw new FormError("Select a valid kitchen, meal or offer.");
  }
  return result;
}

function paise(data: FormData, name: string) {
  const amount = value(data, name, false);
  if (!amount) return null;
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(amount)) {
    throw new FormError("Enter prices in rupees with up to two decimal places.");
  }
  const [rupees, fraction = ""] = amount.split(".");
  const result = Number(rupees) * 100 + Number(fraction.padEnd(2, "0"));
  if (result > 2147483647) throw new FormError("Enter a smaller price or fee.");
  return result;
}

function kolkata(local: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) {
    throw new FormError("Enter valid pickup dates and times.");
  }
  const utc = new Date(`${local}:00Z`);
  if (!Number.isFinite(+utc) || utc.toISOString().slice(0, 16) !== local) {
    throw new FormError("Enter valid pickup dates and times.");
  }
  return `${local}:00+05:30`;
}

function offerDetails(data: FormData) {
  const service_date = value(data, "service_date");
  const pickup_starts_at = kolkata(`${service_date}T${value(data, "pickup_start")}`);
  const pickup_ends_at = kolkata(`${service_date}T${value(data, "pickup_end")}`);
  if (pickup_starts_at >= pickup_ends_at || Date.parse(pickup_ends_at) <= Date.now()) {
    throw new FormError("Use an upcoming pickup window with pickup ending after it starts.");
  }
  const capacityText = value(data, "capacity");
  const capacity = Number(capacityText);
  if (!/^\d+$/.test(capacityText) || capacity > 2147483647) {
    throw new FormError("Enter a valid whole-number capacity.");
  }
  const fulfillmentKinds = data.getAll("fulfillment_kind");
  if (fulfillmentKinds.some(kind => !configuredKinds.some(known => known === kind))) {
    throw new FormError("Choose available fulfillment services.");
  }
  const selection = data.has("configure_fulfillment") ? { fulfillment_kinds: fulfillmentKinds.length ? fulfillmentKinds : null } : {};
  return {
    ...selection,
    service_date, pickup_starts_at, pickup_ends_at, booking_cutoff_at: pickup_starts_at, capacity,
    pickup_location: value(data, "pickup_location"),
    price_paise: paise(data, "price"), fee_paise: paise(data, "fee") ?? 0,
  };
}

async function write(table: string, token: string, body: object, filter?: string) {
  const rows = await supabase<{ id: string }[]>(`/rest/v1/${table}?select=id${filter ?? ""}`, token, {
    method: filter ? "PATCH" : "POST",
    headers: { "Content-Type": "application/json", Prefer: "return=representation" },
    body: JSON.stringify(body),
  });
  if (rows.length !== 1) throw new FormError("The offer changed or you no longer have access. Refresh and try again.");
  return rows[0].id;
}

export async function deleteMeal(kitchenId: string, mealId: string) {
  const access = await catalogueAccess();
  if (!access || (!access.admin && !access.kitchens.includes(kitchenId))) redirect("/catalogue");
  if (!isOfferId(kitchenId) || !isOfferId(mealId)) redirect("/catalogue");
  let offer: { id: string } | undefined;
  let rows: { id: string }[];
  try {
    [offer] = await supabase<{ id: string }[]>(
      `/rest/v1/daily_offers?select=id&kitchen_id=eq.${kitchenId}&meal_id=eq.${mealId}&limit=1`,
      access.token,
    );
    if (offer) redirect("/catalogue?error=This meal has offers and cannot be deleted.");
    rows = await supabase<{ id: string }[]>(
      `/rest/v1/meals?select=id&id=eq.${mealId}&kitchen_id=eq.${kitchenId}`,
      access.token,
      {
        method: "DELETE",
        headers: { Prefer: "return=representation" },
      },
    );
  } catch (error) {
    if (error instanceof SupabaseError) {
      redirect("/catalogue?error=The meal could not be deleted. Remove any linked offers first.");
    }
    throw error;
  }
  if (rows.length !== 1) redirect("/catalogue?error=The meal could not be deleted.");
  revalidatePath("/catalogue");
  revalidatePath("/kitchen/offers");
  redirect("/catalogue?notice=Meal deleted.");
}

function photoStoragePath(url: string | null | undefined) {
  if (!url) return null;
  try {
    const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!base) return null;
    const parsed = new URL(url);
    const expected = new URL(base);
    if (parsed.origin !== expected.origin) return null;
    const prefix = "/storage/v1/object/public/offer-photos/";
    if (!parsed.pathname.startsWith(prefix)) return null;
    const key = decodeURIComponent(parsed.pathname.slice(prefix.length));
    if (!key || key.includes("..") || !/^[A-Za-z0-9._/-]+$/.test(key)) return null;
    return `/storage/v1/object/offer-photos/${key.split("/").map(encodeURIComponent).join("/")}`;
  } catch {
    return null;
  }
}

async function writeOffer(data: FormData, access: NonNullable<Awaited<ReturnType<typeof catalogueAccess>>>,
  kitchen: string, details: object, filter?: string) {
  const photo = data.get("photo");
  if (!(photo instanceof File) || photo.size === 0) {
    return write("daily_offers", access.token, details, filter);
  }
  if (photo.size > 5 * 1024 * 1024) throw new FormError("Choose a photo no larger than 5 MB.");
  const signature = Buffer.from(await photo.slice(0, 12).arrayBuffer());
  const extension = signature.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ? "jpeg"
    : signature.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? "png"
      : signature.toString("ascii", 0, 4) === "RIFF" && signature.toString("ascii", 8, 12) === "WEBP" ? "webp" : null;
  if (!extension) throw new FormError("Choose a JPEG, PNG or WebP image.");
  const existing = filter ? (await supabase<{ photo_url: string | null }[]>(
    `/rest/v1/daily_offers?select=photo_url${filter}`, access.token,
  ))[0]?.photo_url ?? null : null;
  const key = `${kitchen}/${access.id}/${randomUUID()}.${extension}`;
  const photoUrl = new URL(`/storage/v1/object/public/offer-photos/${key}`, process.env.NEXT_PUBLIC_SUPABASE_URL).href;
  const uploadPath = `/storage/v1/object/offer-photos/${key}`;
  try {
    await supabase(uploadPath, access.token, {
      method: "POST",
      headers: { "Content-Type": `image/${extension}`, "x-upsert": "false" },
      body: photo,
    });
  } catch (error) {
    console.error("Offer photo upload failed", {
      kitchen,
      status: error instanceof SupabaseError ? error.status : undefined,
      errorCode: error instanceof SupabaseError ? error.code : undefined,
    });
    try {
      await write("daily_offers", access.token, details, filter);
    } catch {
      throw new FormError("The photo couldn’t be uploaded and the offer could not be saved. Try again.");
    }
    throw new SavedWithoutPhotoError();
  }
  try {
    const id = await write("daily_offers", access.token, { ...details, photo_url: photoUrl }, filter);
    const oldPath = photoStoragePath(existing);
    const newPath = photoStoragePath(photoUrl);
    if (oldPath && oldPath !== newPath) {
      await supabase(oldPath, access.token, { method: "DELETE" }).catch(() => {});
    }
    return id;
  } catch (error) {
    if (error instanceof FormError || (error instanceof SupabaseError && error.status >= 400 && error.status < 500)) {
      await supabase(uploadPath, access.token, { method: "DELETE" }).catch(() => {});
    }
    throw error;
  }
}

export async function signIn(data: FormData) {
  const destination = authDestination(data.get("return_to"), "/catalogue");
  let stage = "rate limit";
  try {
    const password = data.get("password");
    if (typeof password !== "string" || !password) throw new FormError("Enter your email and password.");
    const email = value(data, "email");
    await authAttempt("password", email.toLowerCase());
    stage = "provider";
    const session = await supabase<Session>("/auth/v1/token?grant_type=password", undefined, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    stage = "session";
    await saveSession(session);
  } catch (error) {
    if (error instanceof SupabaseError && error.code === "email_not_confirmed") {
      const message = "Enter the code from your confirmation email or request a new one.";
      redirect(accountUrl("verify", destination) + "&error=" + encodeURIComponent(message));
    }
    const message = error instanceof FormError ? error.message
      : error instanceof SupabaseError && error.status === 429 ? "Too many attempts. Wait a few minutes and try again."
      : error instanceof SupabaseError && [400, 401].includes(error.status)
        ? "Check your email and password and try again." : "Sign-in is unavailable. Try again shortly.";
    if (!(error instanceof FormError) && !(error instanceof SupabaseError && [400, 401, 429].includes(error.status))) {
      console.error("Sign-in failed", {
        stage,
        status: error instanceof SupabaseError ? error.status : undefined,
        errorType: error instanceof Error ? error.name : undefined,
      });
    }
    const retry = data.get("retry_at") === "auth" ? accountUrl("signin", destination) + "&" : destination + "?";
    redirect(retry + "error=" + encodeURIComponent(message));
  }
  redirect(destination);
}

export async function signOut() {
  const jar = await cookies();
  const token = jar.get(sessionCookie)?.value;
  jar.delete(sessionCookie);
  if (token) {
    await supabase("/auth/v1/logout?scope=local", token, {
      method: "POST",
      signal: AbortSignal.timeout(3000),
    }).catch(() => {});
  }
  redirect("/");
}

async function runCatalogue(data: FormData): Promise<string> {
  const requestedPath = data.get("workspace");
  const workspace = typeof requestedPath === "string" &&
    (requestedPath === "/admin" || /^\/(?:kitchen\/offers(?:\/new|\/[\da-f-]{36}\/edit)?|admin\/offers(?:\/[\da-f-]{36})?)$/i.test(requestedPath))
    ? requestedPath : "/catalogue";
  let successPath = workspace.startsWith("/kitchen/offers") ? "/kitchen/offers" : workspace;
  let message: string;
  try {
    const access = await catalogueAccess();
    if (!access || (!access.admin && !access.kitchens.length)) {
      throw new FormError("Sign in with a kitchen staff or admin account.");
    }
    const operation = value(data, "operation");
    if ((operation === "booking_switch" || operation === "response_window") && access.admin) {
      const enabled = value(data, "enabled", false) === "true";
      const minutes = Number(value(data, "response_minutes", false));
      if (operation === "response_window" && (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440)) {
        throw new FormError("Enter a response window between 1 and 1,440 minutes.");
      }
      await supabase("/rest/v1/marketplace_settings?singleton=eq.true", access.token, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(operation === "booking_switch" ? { live_booking_enabled: enabled } : { response_minutes: minutes }),
      });
      message = operation === "response_window" ? "Response window saved." : enabled ? "Booking opened." : "Booking paused.";
    } else if (operation === "kitchen" && access.admin) {
      const locality = value(data, "locality");
      if (locality !== "Dodhpur" && locality !== "Sir Syed Nagar") {
        throw new FormError("Choose a pilot locality.");
      }
      await write("kitchens", access.token, { name: value(data, "name"), locality });
      message = "Kitchen added.";
    } else if (operation === "meal" || operation === "edit_meal") {
      const kitchen_id = id(data, "kitchen_id");
      if (!access.admin && !access.kitchens.includes(kitchen_id)) {
        throw new FormError("Select an assigned kitchen.");
      }
      const details = {
        name: value(data, "name"), contents: value(data, "contents"),
        portion: value(data, "portion"), dietary_notes: value(data, "dietary_notes", false) || null,
        allergen_notes: value(data, "allergen_notes", false) || null,
      };
      if (operation === "edit_meal") {
        await write("meals", access.token, details, `&id=eq.${id(data, "meal_id")}&kitchen_id=eq.${kitchen_id}`);
        message = "Meal updated.";
      } else {
        const meal = await write("meals", access.token, { kitchen_id, ...details });
        if (workspace === "/kitchen/offers/new") {
          successPath = `${workspace}?kitchen=${kitchen_id}&meal=${meal}`;
        }
        message = "Meal added.";
      }
    } else if (operation === "offer") {
      const kitchen_id = id(data, "kitchen_id");
      if (!access.admin && !access.kitchens.includes(kitchen_id)) {
        throw new FormError("Select an assigned kitchen.");
      }
      const details = offerDetails(data);
      await writeOffer(data, access, kitchen_id, {
        ...details, kitchen_id, meal_id: id(data, "meal_id"),
        servings_remaining: details.capacity, status: data.get("intent") === "submit" ? "pending" : "draft",
      });
      message = data.get("intent") === "submit" ? "Offer submitted for approval." : "Offer draft saved.";
    } else {
      const offer = id(data, "offer_id");
      const target = `&id=eq.${offer}`;
      if (operation === "edit_draft") {
        const submit = data.get("intent") === "submit";
        const filter = `${target}&status=eq.draft${access.admin ? "" : `&kitchen_id=in.(${access.kitchens.join(",")})`}`;
        const [draft] = await supabase<{ kitchen_id: string }[]>(`/rest/v1/daily_offers?select=kitchen_id${filter}`, access.token);
        if (!draft) throw new FormError("This offer is no longer a draft. Check its status in Meals & offers.");
        await writeOffer(data, access, draft.kitchen_id, { ...offerDetails(data), status: submit ? "pending" : "draft" }, filter);
        message = submit ? "Offer submitted for approval." : "Offer draft saved.";
      } else if (operation === "submit") {
        await write("daily_offers", access.token, { status: "pending" },
          `${target}&status=eq.draft&pickup_ends_at=gt.now`);
        message = "Offer submitted for approval.";
      } else if (operation === "edit_offer") {
        const filter = `${target}${access.admin ? "" : `&kitchen_id=in.(${access.kitchens.join(",")})`}`;
        const [active] = await supabase<{ kitchen_id: string; status: string }[]>(`/rest/v1/daily_offers?select=kitchen_id,status${filter}`, access.token);
        if (!active) throw new FormError("This offer is unavailable. Refresh and try again.");
        const status = access.admin ? active.status : active.status === "draft" ? "draft" : "pending";
        await writeOffer(data, access, active.kitchen_id, { ...offerDetails(data), status }, filter);
        message = access.admin ? "Offer updated."
          : active.status === "published" ? "Offer changes submitted for approval. It is hidden from students until approved."
          : active.status === "pending" ? "Offer changes saved for approval."
          : "Offer draft saved.";
      } else if (access.admin && operation === "publish") {
        const issue = await reviewPublication(access.token, offer, value(data, "expected_photo", false) || null, true);
        if (issue) throw new FormError(issue);
        message = "Offer approved and published.";
      } else if (access.admin && operation === "hide") {
        await write("daily_offers", access.token, { status: "hidden" }, `${target}&status=eq.published`);
        message = "Offer hidden from the public catalogue.";
      } else {
        throw new FormError("You do not have permission for this action.");
      }
    }
  } catch (error) {
    if (error instanceof SavedWithoutPhotoError) {
      successPath = workspace.startsWith("/kitchen/offers") ? "/kitchen/offers" : workspace;
      redirect(`${successPath}?notice=${encodeURIComponent("Offer details saved. The new photo could not be uploaded.")}`);
    }
    const reason = error instanceof FormError ? error.message
      : error instanceof SupabaseError && error.code === "23503"
        ? "Select a meal that belongs to this kitchen."
        : "The change could not be saved. Check your access and inputs, then try again.";
    const query = new URLSearchParams({ error: reason });
    const kitchen = data.get("kitchen_id");
    if (data.get("preserve") === "yes") return reason;
    if (workspace === "/kitchen/offers/new" && typeof kitchen === "string" && /^[\da-f-]{36}$/i.test(kitchen)) {
      query.set("kitchen", kitchen);
    }
    redirect(`${workspace}?${query}`);
  }
  revalidatePath("/");
  revalidatePath("/catalogue");
  revalidatePath("/explore");
  revalidatePath("/meals/[id]", "page");
  redirect(`${successPath}${successPath.includes("?") ? "&" : "?"}notice=${encodeURIComponent(message)}`);
}

export async function manageCatalogue(data: FormData): Promise<void> {
  await runCatalogue(data);
}

export async function submitOffer(_previous: string, data: FormData) {
  return runCatalogue(data);
}
