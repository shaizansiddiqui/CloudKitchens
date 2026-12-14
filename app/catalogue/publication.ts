import "server-only";
import { deliveryEnabled } from "../fulfillment/options";
import { supabase } from "./data";
import { approvedPhotoUrl } from "./photo-url";

export async function reviewPublication(token: string, id: string, photo: string | null, publish = false) {
  if (photo && !approvedPhotoUrl(photo)) return "Replace the meal photo with an approved upload.";
  const result = await supabase<{ id: string } | { error: string }>("/rest/v1/rpc/review_offer_publication", token, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ target_offer: id, allow_delivery: deliveryEnabled(), publish, expected_photo: photo }),
  });
  return "error" in result ? result.error : null;
}
