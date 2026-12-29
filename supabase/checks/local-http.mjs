import assert from "node:assert/strict";

// Run only on a disposable seeded local stack.
const port = Number(process.env.LOCAL_SUPABASE_PORT ?? 54321);
const key = process.env.LOCAL_SUPABASE_KEY;
assert.ok(key && Number.isInteger(port) && port > 0 && port <= 65535);
assert.equal(process.env.DISPOSABLE_SUPABASE, "yes", "Requires a disposable local stack");

export async function request(path, session, body, expected = 200, method = body ? "POST" : "GET") {
  const response = await fetch("http://127.0.0.1:" + port + path, {
    method,
    headers: {
      apikey: key, "Content-Type": "application/json",
      ...(session && { Authorization: "Bearer " + session.access_token }),
    },
    body: JSON.stringify(body), redirect: "error", signal: AbortSignal.timeout(15000),
  });
  assert.equal(response.status, expected, path + " returned HTTP " + response.status);
  if (response.status !== 204) return response.json();
}

export const login = name => request("/auth/v1/token?grant_type=password", null, {
  email: name + "@example.invalid", password: "CloudKitchens-demo-05",
});
