import type { MetadataRoute } from "next";
import { configured } from "./catalogue/data";
import { loadPlans } from "./market-data";
import { loadPublicOffers } from "./meals/data";
import { publicPages, siteOrigin } from "./seo";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = siteOrigin();
  if (!origin) return [];
  const paths = new Set<string>(Object.keys(publicPages));

  if (configured()) {
    const [catalogue, plans] = await Promise.all([
      loadPublicOffers().catch(() => null),
      loadPlans(),
    ]);
    for (const offer of catalogue?.offers ?? []) {
      paths.add(`/kitchens/${offer.kitchen.id}`);
      paths.add(`/meals/${offer.id}`);
    }
    for (const plan of plans ?? []) {
      paths.add(`/tiffin/${plan.id}`);
      paths.add(`/kitchens/${plan.kitchen_id}`);
    }
  }

  return Array.from(paths, path => ({ url: new URL(path, origin).href }));
}
