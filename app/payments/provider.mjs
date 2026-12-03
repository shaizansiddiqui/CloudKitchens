import { createHmac, timingSafeEqual } from "node:crypto";

function verifyHmac(payload, signature, secret) {
  if (!secret || typeof signature !== "string" || !/^[a-f\d]{64}$/i.test(signature)) return false;
  const expected = createHmac("sha256", secret).update(payload).digest();
  return timingSafeEqual(expected, Buffer.from(signature, "hex"));
}

/** Verify a Razorpay webhook against its original request bytes. */
export function verifyWebhook(rawBody, signature, webhookSecret) {
  return verifyHmac(rawBody, signature, webhookSecret);
}

/** The order ID must come from the server's payment record. */
export function verifyCheckout(serverOrderId, paymentId, signature, keySecret) {
  if (!/^order_[a-z0-9]+$/i.test(serverOrderId) || !/^pay_[a-z0-9]+$/i.test(paymentId)) return false;
  return verifyHmac(serverOrderId + "|" + paymentId, signature, keySecret);
}
