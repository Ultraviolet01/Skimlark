import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

// The Vercel entry point: rewrites send /api/<path> to /api/index?__path=<path>, the function restores the path.
test("vercel function routes the original path and keeps the query", async () => {
  process.env.SESSION_SECRET = "s";
  process.env.KV_REST_API_URL = "https://x.upstash.io";
  process.env.KV_REST_API_TOKEN = "tok";
  const real = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ result: null }), { status: 200 });
  try {
    const { GET, POST } = await import("../api/index.mjs");
    const cfg = await GET(new Request("http://x/api/index?__path=config"));
    assert.equal(cfg.status, 200);
    assert.equal((await cfg.json()).chainId, "dev");
    const bad = await GET(new Request("http://x/api/index?__path=auth/challenge&address=nope"));
    assert.equal(bad.status, 400);   // reached the challenge route, with its query
    const nf = await POST(new Request("http://x/api/index?__path=nothing", { method: "POST", body: "{}" }));
    assert.equal(nf.status, 404);
  } finally { globalThis.fetch = real; }
  const v = JSON.parse(fs.readFileSync(new URL("../vercel.json", import.meta.url)));
  assert.equal(v.outputDirectory, "public");
  assert.deepEqual(v.rewrites[0], { source: "/api/:path*", destination: "/api/index?__path=:path*" });
});
