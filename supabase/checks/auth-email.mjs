import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { request } from "./local-http.mjs";

const port = Number(process.env.LOCAL_MAILPIT_PORT ?? 54324);
assert.ok(Number.isInteger(port) && port > 0 && port <= 65535);
const email = randomUUID() + "@example.invalid";
const password = randomUUID();
const replacement = randomUUID();
const mailbox = async path => {
  const response = await fetch("http://127.0.0.1:" + port + "/api/v1/" + path, {
    redirect: "error", signal: AbortSignal.timeout(5000),
  });
  assert.ok(response.ok);
  return response.json();
};
const seen = new Set();
async function code(subject) {
  for (let i = 0; i < 30; i++) {
    const { messages } = await mailbox("messages");
    const mail = messages.find(m => m.Subject === subject && !seen.has(m.ID)
      && m.To.some(recipient => recipient.Address === email));
    if (mail) {
      seen.add(mail.ID);
      const { HTML } = await mailbox("message/" + mail.ID);
      const token = HTML.match(/<strong>(\d+)<\/strong>/)?.[1];
      assert.ok(token, "Missing email code");
      return token;
    }
    await delay(500);
  }
  assert.fail("No local email for " + subject);
}

const signIn = (password, status) => request("/auth/v1/token?grant_type=password", null, { email, password }, status);
await request("/auth/v1/signup", null, { email, password });
await signIn(password, 400);
const subject = "Verify your Homefin email";
await code(subject);
await delay(2100);
await request("/auth/v1/resend", null, { email, type: "signup" });
const verified = await request("/auth/v1/verify", null, { email, type: "email", token: await code(subject) });
assert.ok(verified.user.email_confirmed_at);
await delay(2100);
await request("/auth/v1/recover", null, { email });
const reset = await request("/auth/v1/verify", null, {
  email, type: "recovery", token: await code("Reset your Homefin password"),
});
await request("/auth/v1/user", reset, { password: replacement }, 200, "PUT");
await signIn(password, 400);
assert.equal((await signIn(replacement, 200)).user.id, verified.user.id);
console.log("Email confirmation, resend, recovery and password replacement passed.");
