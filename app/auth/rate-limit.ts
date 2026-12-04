import "server-only";

import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { headers } from "next/headers";
import { SupabaseError } from "../catalogue/data";

const budget = {
  password: [10, 60, 900],
  delivery: [4, 25, 900],
  verify: [12, 60, 900],
} as const;

const increment = `
for i, key in ipairs(KEYS) do
  if tonumber(redis.call("GET", key) or "0") >= tonumber(ARGV[i]) then
    return 0
  end
end
for _, key in ipairs(KEYS) do
  if redis.call("INCR", key) == 1 then
    redis.call("EXPIRE", key, tonumber(ARGV[#ARGV]))
  end
end
return 1
`;

export async function authAttempt(kind: keyof typeof budget, identity: string) {
  const endpoint = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
  const secret = process.env.AUTH_RATE_LIMIT_SECRET;
  const ipHeader = process.env.AUTH_TRUSTED_IP_HEADER;

  if (!endpoint && !token && !secret && !ipHeader && process.env.NODE_ENV !== "production") return;
  if (!endpoint || !token || !secret || secret.length < 32 || !ipHeader) {
    throw new Error("Authentication rate limiting is unavailable");
  }

  const url = new URL(endpoint);
  if (url.protocol !== "https:" || url.username || url.password) throw new Error("Invalid rate limiter endpoint");

  const ip = (await headers()).get(ipHeader)?.trim();
  if (!ip || !isIP(ip)) throw new Error("Trusted client IP is unavailable");

  const digest = (value: string) => createHmac("sha256", secret).update(value).digest("hex");
  const [accountLimit, ipLimit, ttl] = budget[kind];
  const result = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify([
      "EVAL", increment, 2,
      `homefin:auth:${kind}:account:${digest(identity)}`,
      `homefin:auth:${kind}:ip:${digest(ip)}`,
      accountLimit, ipLimit, ttl,
    ]),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(3000),
  });
  if (!result.ok) throw new Error("Authentication rate limiting is unavailable");
  const { result: allowed } = await result.json();
  if (allowed === 0) throw new SupabaseError(429);
  if (allowed !== 1) throw new Error("Authentication rate limiting is unavailable");
}
