import { configured, supabase } from "../../catalogue/data";
import { brand } from "../../marketplace";

export async function GET() {
  try {
    if (!configured()) throw new Error("Database configuration is missing");
    const [settings] = await supabase<{ singleton: boolean }[]>(
      "/rest/v1/marketplace_settings?select=singleton",
      undefined,
      { signal: AbortSignal.timeout(5000) },
    );
    if (!settings?.singleton) throw new Error("Marketplace settings are missing");
    return Response.json({ status: "ok" });
  } catch {
    console.error(`${brand.name} readiness check failed`);
    return Response.json({ status: "unavailable" }, { status: 503 });
  }
}
