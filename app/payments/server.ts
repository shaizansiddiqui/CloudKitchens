import { supabase } from "../catalogue/data";
import { paymentFlags } from "./flags";
import { type Attempt, userRpc } from "./data";

export type ProviderPayment = {
  id: string; amount: number; currency: string; status: string; captured: boolean; order_id: string | null;
};
export type ProviderQr = {
  id: string; image_url: string; close_by: number; status: string;
  payments_count_received: number; payments_amount_received: number;
};
export type ProviderRefund = { id: string; payment_id: string; amount: number; status: string };
type ProviderOrder = { id: string; amount: number; currency: string; receipt: string };

function serviceKey() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("Payment storage is unavailable.");
  return key;
}

export function paymentRpc<T>(name: string, body: object) {
  return userRpc<T>(name, serviceKey(), body);
}

export async function activeAttempt(booking: string) {
  const [attempt] = await supabase<Attempt[]>(
    `/rest/v1/payment_attempts?select=*&booking_id=eq.${booking}&state=in.(open,creating)&limit=1`, serviceKey(),
  );
  return attempt;
}

export async function latestCheckoutOrder(booking: string) {
  const [attempt] = await supabase<{ provider_id: string }[]>(
    `/rest/v1/payment_attempts?select=provider_id&booking_id=eq.${booking}&method=eq.online&provider_id=not.is.null&order=created_at.desc&limit=1`,
    serviceKey(),
  );
  return attempt?.provider_id;
}

export async function updateAttempt(id: string, state: Attempt["state"], changes: Partial<Attempt>) {
  return supabase<Attempt[]>(`/rest/v1/payment_attempts?id=eq.${id}&state=eq.${state}`, serviceKey(), {
    method: "PATCH", headers: { "Content-Type": "application/json", Prefer: "return=representation" }, body: JSON.stringify(changes),
  });
}

export class RazorpayRequestError extends Error {
  constructor(public status: number) {
    super("Razorpay could not verify or complete this request.");
  }
}

export async function razorpay<T>(path: string, body?: object, headers?: Record<string, string>) {
  if (!paymentFlags().provider) throw new Error("Razorpay is unavailable.");
  const response = await fetch(`https://api.razorpay.com/v1/${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: "Basic " + Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString("base64"),
      "Content-Type": "application/json",
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new RazorpayRequestError(response.status);
  return response.json() as Promise<T>;
}

export function qrImage(url: string) {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" || !/(^|\.)(razorpay\.com|rzp\.io)$/.test(parsed.hostname)) {
    throw new Error("Razorpay returned an unexpected QR image.");
  }
  return url;
}

export async function settlePayment(eventId: string, eventType: string, channelId: string, payment: ProviderPayment) {
  if (payment.status !== "captured" || payment.captured !== true || !/^pay_[a-z\d]+$/i.test(payment.id)) return;
  await paymentRpc("settle_booking_payment", {
    event_id: eventId, event_name: eventType, channel_id: channelId, payment_id: payment.id,
    paid_amount: payment.amount, paid_currency: payment.currency,
  });
}

export async function applyRefund(eventId: string, eventType: string, refund: ProviderRefund) {
  if (!/^rfnd_[a-z\d]+$/i.test(refund.id) || !/^pay_[a-z\d]+$/i.test(refund.payment_id)
    || !["pending", "processed", "failed"].includes(refund.status)) throw new Error("Unexpected refund response.");
  await paymentRpc("apply_booking_refund", {
    event_id: eventId, event_name: eventType, payment_id: refund.payment_id, refund_id: refund.id,
    refund_amount: refund.amount, provider_status: refund.status,
  });
}

export async function closeQr(attempt: Attempt) {
  if (attempt.method === "test_qr") {
    await paymentRpc("close_test_qr", { target_attempt: attempt.id });
    return;
  }
  if (attempt.method !== "qr" || attempt.state !== "open" || !attempt.provider_id) {
    throw new Error("A digital payment is pending verification.");
  }
  const path = `payments/qr_codes/${attempt.provider_id}`;
  let qr = await razorpay<ProviderQr>(path);
  if (qr.status === "active") qr = await razorpay<ProviderQr>(path + "/close", {});
  const { items } = await razorpay<{ items: ProviderPayment[] }>(path + "/payments");
  for (const payment of items) {
    await settlePayment("qr-check:" + payment.id, "qr-reconciliation", attempt.provider_id, payment);
  }
  if (qr.status !== "closed" || qr.payments_count_received !== 0 || qr.payments_amount_received !== 0 || items.length) {
    throw new Error("A UPI payment is pending verification. Refresh the bill for its latest status.");
  }
  await updateAttempt(attempt.id, "open", { state: "closed" });
}

export async function createProviderAttempt(attempt: Attempt, amount: number) {
  if (attempt.method === "test_qr") return {
    provider_id: "test_qr_" + attempt.id, expires_at: attempt.expires_at, image_url: null,
  };
  if (attempt.method === "qr") {
    const qr = await razorpay<ProviderQr & { payment_amount: number }>("payments/qr_codes", {
      type: "upi_qr", usage: "single_use", fixed_amount: true, payment_amount: amount,
      close_by: Math.floor(Date.parse(attempt.expires_at) / 1000),
      description: "Homefin booking", notes: { booking: attempt.booking_id, attempt: attempt.id },
    });
    if (!/^qr_[a-z\d]+$/i.test(qr.id) || qr.payment_amount !== amount || !qr.close_by) throw new Error("Unexpected QR response.");
    // Persist the QR identifier even when the provider uses an unsupported image host.
    return { provider_id: qr.id, expires_at: new Date(qr.close_by * 1000).toISOString(), image_url: qr.image_url };
  }
  const order = await razorpay<ProviderOrder>("orders", {
    amount, currency: "INR", receipt: attempt.id, notes: { booking: attempt.booking_id },
  });
  if (!/^order_[a-z\d]+$/i.test(order.id) || order.amount !== amount
    || order.currency !== "INR" || order.receipt !== attempt.id) throw new Error("Unexpected Razorpay order response.");
  return { provider_id: order.id, image_url: null };
}
