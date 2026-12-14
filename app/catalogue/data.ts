import { cache } from "react";
import { cookies } from "next/headers";

export const sessionCookie = "ck_catalogue_session";

export function configured() {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
}

export class SupabaseError extends Error {
  constructor(public status: number, public code?: string) {
    super("Supabase request failed");
  }
}

export async function supabase<T>(path: string, token?: string, init?: RequestInit): Promise<T> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Supabase is not configured");

  const response = await fetch(new URL(path, url), {
    signal: AbortSignal.timeout(8000),
    ...init,
    cache: "no-store",
    headers: {
      apikey: key,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init?.headers,
    },
  });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    if (response.status >= 500) {
      console.error("Supabase upstream error", {
        endpoint: path.split("?")[0], status: response.status,
      });
    }
    const code = typeof error?.error_code === "string" ? error.error_code
      : typeof error?.code === "string" ? error.code : undefined;
    throw new SupabaseError(response.status, code);
  }
  // PostgREST inserts with return=minimal succeed with an empty 201 body.
  if (response.status === 204) return undefined as T;
  if (response.status === 201) {
    const body = await response.text();
    return body ? JSON.parse(body) : undefined as T;
  }
  return response.json();
}

export const accountSession = cache(async () => {
  const token = (await cookies()).get(sessionCookie)?.value;
  if (!token) return null;
  try {
    const user = await supabase<{ id: string; email?: string; email_confirmed_at?: string;
      identities?: { provider: string }[] }>("/auth/v1/user", token);
    return { ...user, token };
  } catch (error) {
    if (error instanceof SupabaseError && (error.status === 401 || error.code === "bad_jwt" || error.code === "session_not_found")) return null;
    throw error;
  }
});

export const catalogueAccess = cache(async () => {
  const session = await accountSession();
  if (!session) return null;
  const { id, token } = session;
  const [admins, assignments] = await Promise.all([
    supabase<{ user_id: string }[]>(`/rest/v1/marketplace_admins?select=user_id&user_id=eq.${id}`, token),
    supabase<{ kitchen_id: string }[]>(`/rest/v1/kitchen_staff?select=kitchen_id&user_id=eq.${id}`, token),
  ]);
  const role: "admin" | "kitchen" | "student" = admins.length ? "admin" : assignments.length ? "kitchen" : "student";
  return { id, token, role, admin: role === "admin", kitchens: role === "kitchen" ? assignments.map(row => row.kitchen_id) : [] };
});

export type Kitchen = { id: string; name: string; locality: string; suspended: boolean };
export type Meal = {
  id: string; name: string; contents: string; portion: string;
  dietary_notes: string | null; allergen_notes: string | null;
  description?: string | null; vegetarian?: boolean; course?: "breakfast" | "lunch" | "dinner" | "snacks";
  photo_url?: string | null; approval_status?: "draft" | "pending" | "approved" | "rejected" | "suspended" | "archived";
  rejection_reason?: string | null; pending_revision?: unknown;
  default_price_paise?: number | null; compare_at_paise?: number | null; default_fee_paise?: number;
  default_capacity?: number; default_pickup_location?: string;
  default_pickup_start?: string; default_pickup_end?: string; default_booking_cutoff?: string; default_booking_opens?: string | null;
  default_fulfillment_kinds?: string[] | null;
};
export type Offer = {
  fulfillment_kinds: import("../fulfillment/data").ConfiguredKind[] | null;
  id: string; service_date: string; pickup_starts_at: string; pickup_ends_at: string;
  booking_cutoff_at: string; booking_opens_at: string | null; pickup_location: string; price_paise: number | null;
  fee_paise: number; total_paise: number | null; capacity: number; servings_remaining: number;
  photo_url: string | null; sales_paused?: boolean;
  status: "draft" | "pending" | "published" | "hidden"; meal: Meal; kitchen: Kitchen;
};

export const offerSelect = "id,fulfillment_kinds,service_date,pickup_starts_at,pickup_ends_at,booking_cutoff_at,booking_opens_at,pickup_location,price_paise,fee_paise,total_paise,capacity,servings_remaining,photo_url,sales_paused,status,meal:meals!inner(id,name,contents,portion,dietary_notes,allergen_notes,description,vegetarian,course,photo_url,approval_status,rejection_reason,default_price_paise,default_fee_paise,default_capacity,default_pickup_location,default_pickup_start,default_pickup_end,default_booking_cutoff,default_booking_opens,default_fulfillment_kinds),kitchen:kitchens!inner(id,name,locality,suspended)";
export const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
export const pickupDate = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short",
});
export const pickupTime = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata", timeStyle: "short",
});
