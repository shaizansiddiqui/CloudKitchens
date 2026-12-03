import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { verifyCheckout, verifyWebhook } from "../app/payments/provider.mjs";

const sign = (body, secret) => createHmac("sha256", secret).update(body).digest("hex");

test("webhook signatures bind the exact raw body and webhook secret", () => {
  const message = Buffer.from('{"event":"payment.captured"}');
  const signature = sign(message, "sandbox-webhook-secret");
  assert.equal(verifyWebhook(message, signature, "sandbox-webhook-secret"), true);
  assert.equal(verifyWebhook(Buffer.from(message + "\n"), signature, "sandbox-webhook-secret"), false);
  assert.equal(verifyWebhook(message, signature, ""), false);
  assert.equal(verifyWebhook(message, "not-a-hmac", "sandbox-webhook-secret"), false);
});

test("checkout signatures bind the server-side order and provider payment ID", () => {
  const signature = sign("order_1|pay_1", "sandbox-key-secret");
  assert.equal(verifyCheckout("order_1", "pay_1", signature, "sandbox-key-secret"), true);
  assert.equal(verifyCheckout("order_2", "pay_1", signature, "sandbox-key-secret"), false);
  assert.equal(verifyCheckout("order_1", "pay_2", signature, "sandbox-key-secret"), false);
});
