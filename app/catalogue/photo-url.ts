import "server-only";

export function approvedPhotoUrl(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.hash || url.href.length > 2048) return null;

    const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (supabase && url.origin === new URL(supabase).origin
      && url.pathname.startsWith("/storage/v1/object/public/")) {
      return url.href;
    }

    const origins = (process.env.OFFER_PHOTO_ORIGINS ?? "").split(",").map(origin => origin.trim());
    return origins.includes(url.origin) ? url.href : null;
  } catch {
    return null;
  }
}
