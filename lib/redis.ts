import "server-only";

import { Redis, type Requester } from "@upstash/redis";

export function createRedisClient(endpoint: string, token: string) {
  const baseUrl = new URL(endpoint);
  if (baseUrl.protocol !== "https:" || baseUrl.username || baseUrl.password) {
    throw new Error("Invalid rate limiter endpoint");
  }

  // Keep authentication writes single-attempt and reject redirects.
  const requester: Requester = {
    async request<TResult>({ body, headers, path }: Parameters<Requester["request"]>[0]) {
      const url = new URL(baseUrl);
      if (path?.length) url.pathname = `${url.pathname.replace(/\/$/, "")}/${path.join("/")}`;
      const response = await fetch(url, {
        method: "POST",
        headers: { ...headers, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(3000),
      });
      if (!response.ok) throw new Error("Authentication rate limiting is unavailable");
      return await response.json() as { result?: TResult; error?: string };
    },
  };

  return new Redis(requester);
}
