import { supabase } from "../catalogue/data";

export type Bill = { booking_id: string; number: number; kitchen_name: string; item_name: string; amount: number; created_at: string };
export type Payment = {
  id: string; booking_id: string; method: "online" | "qr" | "test_qr" | "cash"; reference: string | null;
  amount: number; received_at: string; duplicate: boolean;
  refund_status: "pending" | "processed" | "failed" | null; refund_reference: string | null;
};
export const paymentSelect = "id,booking_id,method,reference,amount,received_at,duplicate,refund_status,refund_reference";

export type Attempt = {
  id: string; booking_id: string; method: "online" | "qr" | "test_qr"; state: "creating" | "open" | "closed" | "settled";
  provider_id: string | null; image_url: string | null; expires_at: string;
};
export type PaymentPermission = { student: boolean; staff: boolean; admin: boolean; status: string };

export const endedBooking = (status: string) => ["expired", "rejected", "cancelled"].includes(status);
export const canCollect = (status: string) => status === "ready" || status === "arrived";

export function paymentStatus(payment: Payment | undefined, bookingStatus: string, pending = false) {
  if (payment?.refund_status === "processed") return "Refunded";
  if (payment?.refund_status) return "Refund pending";
  if (payment) return bookingStatus === "requested" ? "Paid · Awaiting kitchen confirmation" : "Paid";
  if (pending) return "Payment pending verification";
  return endedBooking(bookingStatus) ? "Booking closed" : "Amount due";
}

export async function billing(booking: string, token: string) {
  const filter = `booking_id=eq.${booking}`;
  const [[bill], payments, [attempt]] = await Promise.all([
    supabase<Bill[]>(`/rest/v1/booking_bills?select=*&${filter}`, token),
    supabase<Payment[]>(`/rest/v1/booking_payments?select=${paymentSelect}&${filter}&order=received_at`, token),
    supabase<Pick<Attempt, "id" | "method" | "state" | "expires_at">[]>(
      `/rest/v1/payment_attempts?select=id,method,state,expires_at&${filter}&state=in.(creating,open)&limit=1`, token,
    ),
  ]);
  return { bill, payments, attempt, payment: payments.find(item => !item.duplicate) };
}

export async function userRpc<T>(name: string, token: string, body: object) {
  return supabase<T>("/rest/v1/rpc/" + name, token, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
}

export async function cashCollectionEnabled() {
  if (process.env.HOMEFIN_CASH_COLLECTION !== "true") return false;
  const [settings] = await supabase<{ cash_collection_enabled: boolean }[]>(
    "/rest/v1/marketplace_settings?select=cash_collection_enabled",
  );
  return settings?.cash_collection_enabled === true;
}
