import { cache } from "react";
import { configured, supabase } from "./catalogue/data";

export type Plan = {
  id: string; kitchen_id: string; name: string; cadence: string; meals: number; price_paise: number;
  window_description: string; sample_menu: string; fulfillment: string; policy: string; published: boolean;
};

export const loadPlans = cache(async () => {
  if (!configured()) return null;
  return supabase<Plan[]>("/rest/v1/meal_plans?select=*&published=eq.true&order=name,id").catch(() => null);
});
