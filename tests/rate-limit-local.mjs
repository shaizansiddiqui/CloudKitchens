import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { budget, increment } from "../app/auth/rate-policy.ts";

// Only the disposable, network-isolated Redis container documented in the release checks.
function redis(...args) {
  return Number(execFileSync("docker", ["exec", "homefin-p0-rate-local", "redis-cli", "--raw", ...args.map(String)]));
}
for (const [kind, limits] of Object.entries(budget)) {
  const [account, ip, ttl] = limits;
  const prefix = randomUUID();
  const check = (name, address) => redis("EVAL", increment, 2, prefix + name, prefix + address, ...limits);
  for (let n = 0; n < account; n++) assert.equal(check("user", "ip"), 1);
  assert.equal(check("user", "other"), 0);
  assert.equal(redis("EXISTS", prefix + "other"), 0);
  const expiry = redis("TTL", prefix + "user");
  assert.ok(expiry > 0 && expiry <= ttl);
  for (let n = account; n < ip; n++) assert.equal(check("user" + n, "ip"), 1);
  assert.equal(check("fresh", "ip"), 0);
  assert.equal(redis("EXISTS", prefix + "fresh"), 0);
  redis("EXPIRE", prefix + "user", 0);
  assert.equal(check("user", "other"), 1);
  console.log(kind, "account, IP, expiry and atomic rejection passed");
}
