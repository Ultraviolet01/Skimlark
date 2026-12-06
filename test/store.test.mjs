import test from "node:test";
import assert from "node:assert/strict";
import { redisStore, mutate } from "../server/store.mjs";
import { createApp } from "../server/core.mjs";

// A stand-in for Upstash's REST API: POST [command, ...args] with a bearer token, answers { result }.
// It runs GET, SET (with NX) and the store's compare-and-swap script the way Redis would.
function fakeUpstash(token = "tok") {
  const db = new Map(), seen = [];
  const fetchImpl = async (url, init) => {
    if (init.headers.authorization !== "Bearer " + token) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });
    const [cmd, ...a] = JSON.parse(init.body);
    seen.push(cmd);
    let result;
    if (cmd === "GET") result = db.has(a[0]) ? db.get(a[0]) : null;
    else if (cmd === "SET") { if (a[2] === "NX" && db.has(a[0])) result = null; else { db.set(a[0], a[1]); result = "OK"; } }
    else if (cmd === "EVAL") {
      assert.match(a[0], /cjson\.decode\(cur\)\['e'\] ~= ARGV\[1\]/);
      assert.equal(a[1], "1");
      const [, , key, etag, value] = a;
      const cur = db.get(key);
      result = cur && JSON.parse(cur).e === etag ? (db.set(key, value), 1) : 0;
    } else return new Response(JSON.stringify({ error: "unknown command" }), { status: 400 });
    return new Response(JSON.stringify({ result }), { status: 200 });
  };
  return { db, seen, fetchImpl };
}

test("redis store: create once, update only with the current etag", async () => {
  const up = fakeUpstash();
  const s = redisStore({ url: "https://x.upstash.io", token: "tok", fetchImpl: up.fetchImpl });
  assert.deepEqual(await s.read("a"), { value: null, etag: null });
  assert.equal(await s.create("a", { n: 1 }), true);
  assert.equal(await s.create("a", { n: 2 }), false);
  const r = await s.read("a");
  assert.deepEqual(r.value, { n: 1 });
  assert.equal(await s.update("a", { n: 3 }, r.etag), true);
  assert.equal(await s.update("a", { n: 4 }, r.etag), false);   // stale etag
  assert.deepEqual((await s.read("a")).value, { n: 3 });
  assert.ok([...up.db.keys()].every((k) => k.startsWith("skimlark:")));
  assert.equal(await mutate(s, "count", (v) => v + 1, 0), 1);
  assert.equal(await mutate(s, "count", (v) => v + 1, 0), 2);
});

test("redis store: needs its settings, reports errors", async () => {
  assert.throws(() => redisStore({ url: "", token: "" }), /Redis is not configured/);
  const s = redisStore({ url: "https://x.upstash.io", token: "wrong", fetchImpl: fakeUpstash().fetchImpl });
  await assert.rejects(s.read("a"), /Unauthorized/);
});

test("the game API runs on the redis store", async () => {
  const up = fakeUpstash();
  const app = createApp({ store: redisStore({ url: "https://x.upstash.io", token: "tok", fetchImpl: up.fetchImpl }), secret: "s", env: {} });
  const r = await app.handle(new Request("http://x/api/leaderboard"));
  assert.equal(r.status, 200);
  assert.deepEqual((await r.json()).entries, []);
});
