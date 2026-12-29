import assert from "node:assert/strict";

const port = Number(process.env.LOCAL_WORKER_PORT ?? 8787);
assert.ok(Number.isInteger(port) && port > 0 && port <= 65535);
const endpoint = "http://127.0.0.1:" + port + "/api/health";
const durations = [];
async function probe() {
  const start = performance.now();
  const response = await fetch(endpoint, { redirect: "error", signal: AbortSignal.timeout(8000) });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).status, "ok");
  durations.push(performance.now() - start);
}
for (let round = 0; round < 5; round++) {
  await Promise.all(Array.from({ length: 5 }, probe));
}
durations.sort((a, b) => a - b);
console.log("25 local readiness probes passed. p95", Math.round(durations[23]), "ms");
