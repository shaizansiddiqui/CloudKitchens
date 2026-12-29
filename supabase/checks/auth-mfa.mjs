import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { login, request } from "./local-http.mjs";

// RFC 6238, matching the six-digit, 30-second factors enrolled by the app.
function totp(secret) {
  const bits = [...secret.replace(/=+$/, "")].map(char =>
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(char).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from(bits.match(/.{8}/g).map(byte => parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const digest = createHmac("sha1", key).update(counter).digest();
  const value = digest.readUInt32BE(digest.at(-1) & 15) & 0x7fffffff;
  return String(value % 1000000).padStart(6, "0");
}

for (const name of ["staff-dodhpur", "admin"]) {
  const initial = await login(name);
  const path = "/rest/v1/bookings?select=id&kitchen_id=eq.00000000-0000-4000-8000-000000000201";
  assert.equal((await request(path, initial)).length, 0, name + " could read orders without MFA");
  const factor = await request("/auth/v1/factors", initial, { factor_type: "totp", issuer: "Homefin" });
  const base = "/auth/v1/factors/" + factor.id;
  const challenge = await request(base + "/challenge", initial, {});
  const verified = await request(base + "/verify", initial, {
    challenge_id: challenge.id, code: totp(factor.totp.secret),
  });
  assert.ok((await request(path, verified)).length > 0, name + " could not read orders with MFA");
  await request(base, verified, undefined, 200, "DELETE");
  console.log(name + " assurance checks passed.");
}
