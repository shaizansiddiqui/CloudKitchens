import { supabase } from "../catalogue/data";
import type { KitchenOption, MealOption } from "./data";

export function deliveryEnabled() {
  return process.env.HOMEFIN_DELIVERY === "true";
}

export async function mealFulfillment(id: string) {
  const result = await supabase<{ configured: boolean; options: MealOption[] } | null>(
    "/rest/v1/rpc/meal_fulfillment", undefined, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ target_offer: id }),
    },
  );
  return {
    configured: result?.configured ?? false,
    options: (result?.options ?? []).filter(option => option.kind !== "delivery" || deliveryEnabled()),
  };
}


export async function kitchenOptions(id: string, token: string) {
  const [config] = await supabase<{ options: KitchenOption[] }[]>(
    `/rest/v1/kitchen_fulfillment?select=options&kitchen_id=eq.${id}`, token,
  );
  return config?.options ?? [];
}


export async function loadKitchenFulfillment(id: string, token?: string) {
  return kitchenOptions(id, token ?? "");
}
