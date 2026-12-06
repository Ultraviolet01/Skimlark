import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server/core.mjs";
import { memoryStore } from "../server/store.mjs";
import { testWallet } from "./wallet.mjs";
import { refereeFromSeed } from "../server/ticket.mjs";
import crypto from "node:crypto";

function setup(extra = {}, startAt = 1_700_000_000_000) {
  let t = startAt;
  const app = createApp({ store: memoryStore(), secret: "s3cret", now: () => t, env: {}, ...extra });
  const call = async (method, path, body, token) => {
    const r = await app.handle(new Request("http://x" + path, { method, headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}) }, body: body ? JSON.stringify(body) : undefined }));
    return { status: r.status, body: await r.json() };
  };
  // Sign in the way the game does: ask for a challenge, have the wallet sign it, send the proof back
  const login = async (label) => {
    const w = testWallet(label);
    const c = await call("GET", "/api/auth/challenge?address=" + w.address);
    return call("POST", "/api/auth/adena", { token: c.body.token, proof: w.signArbitrary(c.body.message) });
  };
  const join = async (label, name) => { const a = await login(label); const n = await call("POST", "/api/pilot", { name }, a.body.token); return { token: a.body.token, address: a.body.address, status: n.status, body: n.body }; };
  return { app, call, join, login, advance: (ms) => { t += ms; } };
}

test("Adena sign-in: the wallet signs a challenge, the address becomes the pilot", async () => {
  const { call, login, advance } = setup();
  assert.equal((await call("POST", "/api/pilot", { name: "Nobody1" })).status, 401);
  assert.equal((await call("GET", "/api/auth/challenge?address=0xabc")).status, 400);
  const a = await login("acct-1");
  assert.equal(a.status, 200); assert.equal(a.body.name, null);
  assert.equal(a.body.address, testWallet("acct-1").address);
  await call("POST", "/api/pilot", { name: "Comet_1" }, a.body.token);
  const back = await login("acct-1");   // same wallet, same pilot
  assert.equal(back.body.name, "Comet_1");

  const w = testWallet("acct-2"), other = testWallet("acct-3");
  const c = (await call("GET", "/api/auth/challenge?address=" + w.address)).body;
  assert.match(c.message, /Sign in to Skimlark/);
  assert.equal(c.chainId, "dev");
  // someone else's wallet can't sign for this address
  const theirs = other.signArbitrary(c.message, { as: w.address });
  assert.equal((await call("POST", "/api/auth/adena", { token: c.token, proof: theirs })).status, 401);
  // a signature over different text, or for another network, fails
  assert.equal((await call("POST", "/api/auth/adena", { token: c.token, proof: w.signArbitrary(c.message + " ") })).status, 401);
  assert.equal((await call("POST", "/api/auth/adena", { token: c.token, proof: w.signArbitrary(c.message, { chain: "gnoland-1" }) })).status, 401);
  assert.equal((await call("POST", "/api/auth/adena", { token: c.token + "x", proof: w.signArbitrary(c.message) })).status, 401);
  // the right proof works once, then can't be replayed
  const good = w.signArbitrary(c.message);
  assert.equal((await call("POST", "/api/auth/adena", { token: c.token, proof: good })).status, 200);
  assert.equal((await call("POST", "/api/auth/adena", { token: c.token, proof: good })).status, 409);
  // challenges expire after 5 minutes
  const late = (await call("GET", "/api/auth/challenge?address=" + w.address)).body;
  advance(6 * 60_000);
  assert.equal((await call("POST", "/api/auth/adena", { token: late.token, proof: w.signArbitrary(late.message) })).status, 401);
});

test("on-chain: a validated run comes back with a ticket the arcade realm can verify", async () => {
  const seed = "11".repeat(32);
  const { call, join, advance } = setup({ env: { REFEREE_SEED: seed, GNO_REALM: "gno.land/r/g1x/arcade", GNO_CHAIN_ID: "dev" } });
  const conf = (await call("GET", "/api/config")).body;
  assert.equal(conf.onChain, true); assert.equal(conf.chainId, "dev"); assert.equal(conf.realm, "gno.land/r/g1x/arcade");
  const p = await join("chain-1", "Orbit");
  const runId = (await call("POST", "/api/run/start", { pilot: "ace" }, p.token)).body.runId;
  advance(30_000);
  const f = (await call("POST", "/api/run/finish", { runId, meters: 300, durationMs: 29_000, nearMisses: 2 }, p.token)).body;
  assert.equal(f.status, "validated");
  const parts = f.chain.ticket.split(":");
  assert.equal(parts.length, 14);
  assert.deepEqual([parts[0], parts[1], parts[2], parts[3], parts[5], parts[6], parts[7], parts[8], parts[9]], ["skimlark", "v2", "dev", p.address, "300", "2", "ace", "0", "1"]);
  assert.equal(parts[12], parts[10]);   // the days flown this week: just today
  assert.match(parts[4], /^[0-9a-f]{32}$/);
  assert.equal(f.chain.realm, "gno.land/r/g1x/arcade");
  const pub = Buffer.from(refereeFromSeed(seed).publicHex, "hex");
  const key = crypto.createPublicKey({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), pub]), format: "der", type: "spki" });
  assert.ok(crypto.verify(null, Buffer.from(f.chain.ticket), key, Buffer.from(f.chain.sig, "hex")));
  // without the referee settings, no ticket
  const off = setup();
  const q = await off.join("chain-2", "Orbit2");
  const r2 = (await off.call("POST", "/api/run/start", { pilot: "ace" }, q.token)).body.runId;
  off.advance(30_000);
  assert.equal((await off.call("POST", "/api/run/finish", { runId: r2, meters: 300, durationMs: 29_000 }, q.token)).body.chain, null);
});

test("pilot names are unique ignoring case, and validated", async () => {
  const { call, join } = setup();
  const a = await join("acct-a", "Comet_1");
  assert.equal(a.status, 200);
  assert.equal((await join("acct-b", "comet_1")).status, 409);
  assert.equal((await join("acct-c", "x")).status, 400);
  assert.equal((await call("POST", "/api/pilot", { name: "COMET_1" }, a.token)).status, 200);
});

test("runs need a pilot token and forged tokens fail", async () => {
  const { call, join, login } = setup();
  assert.equal((await call("POST", "/api/run/start", { pilot: "rookie" })).status, 401);
  const noName = (await login("no-name")).body.token;
  assert.equal((await call("POST", "/api/run/start", { pilot: "rookie" }, noName)).status, 403);
  assert.equal((await call("POST", "/api/run/start", { pilot: "rookie" }, "abc.def")).status, 401);
});

test("valid run ranks, cheats and replays are refused", async () => {
  const { call, join, advance } = setup();
  const me = await join("acct-Zippy", "Zippy");
  const { body: s1 } = await call("POST", "/api/run/start", { pilot: "rookie" }, me.token);
  advance(4000);
  const ok = await call("POST", "/api/run/finish", { runId: s1.runId, meters: 70, durationMs: 4000 }, me.token);
  assert.equal(ok.body.status, "validated");
  assert.equal(ok.body.rank, 1);
  assert.equal((await call("POST", "/api/run/finish", { runId: s1.runId, meters: 70, durationMs: 4000 }, me.token)).status, 409);

  const { body: s2 } = await call("POST", "/api/run/start", { pilot: "blaster" }, me.token);
  advance(4000);
  const bad = await call("POST", "/api/run/finish", { runId: s2.runId, meters: 5000, durationMs: 4000 }, me.token);
  assert.equal(bad.body.status, "rejected");

  const { body: s3 } = await call("POST", "/api/run/start", { pilot: "blaster" }, me.token);
  advance(1000);
  const slow = await call("POST", "/api/run/finish", { runId: s3.runId, meters: 10, durationMs: 60000 }, me.token);
  assert.equal(slow.body.status, "rejected");

  const board = await call("GET", "/api/leaderboard", null, me.token);
  assert.equal(board.body.entries.length, 1);
  assert.equal(board.body.entries[0].username, "Zippy");
  assert.equal(board.body.me.rank, 1);
});

test("a worse run does not replace the best", async () => {
  const { call, join, advance } = setup();
  const me = await join("acct-Steady", "Steady");
  for (const m of [100, 40]) {
    const { body: s } = await call("POST", "/api/run/start", { pilot: "ace" }, me.token);
    advance(6000);
    await call("POST", "/api/run/finish", { runId: s.runId, meters: m, durationMs: 6000 }, me.token);
  }
  assert.equal((await call("GET", "/api/leaderboard", null, me.token)).body.me.points, 100);
});

test("points: 1 per metre + 50 per near miss, near misses are capped by distance, board ranks by points", async () => {
  const { call, join, advance } = setup();
  const a = await join("acct-near", "NearMiss");
  const b = await join("acct-far", "FarFlyer");
  const run = async (who, body, ms = 20000) => {
    const { body: s } = await call("POST", "/api/run/start", { pilot: "rookie" }, who.token);
    advance(ms + 100);
    return (await call("POST", "/api/run/finish", { runId: s.runId, durationMs: ms, ...body }, who.token)).body;
  };
  const r1 = await run(a, { meters: 300, nearMisses: 10 });
  assert.equal(r1.points, 300 + 10 * 50);
  const r2 = await run(b, { meters: 600, nearMisses: 0 }, 60000);   // flew further, but fewer points than 300 m + 10 near misses
  assert.equal(r2.points, 600);
  assert.equal(r2.rank, 2);
  const r3 = await run(b, { meters: 100, nearMisses: 5000 });   // absurd near-miss count is capped to what 100 m allows
  assert.equal(r3.points, 100 + 50 * 23);
  const board = (await call("GET", "/api/leaderboard", null, a.token)).body.entries;
  assert.deepEqual(board.map((e) => [e.username, e.points]), [["FarFlyer", 1250], ["NearMiss", 800]].sort((x, y) => y[1] - x[1]));
});

test("streak: 3 days in a row banks 1 life, 6 days +2, saved to the account; a missed day starts over", async () => {
  const DAY = 86_400_000;
  const SEASON = 20794 * DAY + 3_600_000;   // the first day of the 6-month quest season, an hour in
  const { call, join, login, advance } = setup({}, SEASON);
  const Traits = (await import("node:module")).createRequire(import.meta.url)("../public/js/traits.js");
  const me = await join("acct-streak", "Streaker");
  const metres = Math.floor(Traits.maxPossibleMeters(130));
  // a "full day": enough runs to finish the three dailies and fly well over 5 minutes
  async function fullDay() {
    let last;
    for (let i = 0; i < 8; i++) {
      const { body: s } = await call("POST", "/api/run/start", { pilot: "rookie" }, me.token);
      advance(131_000);
      const r = await call("POST", "/api/run/finish", { runId: s.runId, meters: metres, durationMs: 130_000, stardust: 3000, powerups: 100, horns: 20, nearMisses: 300 }, me.token);
      assert.equal(r.body.status, "validated");
      last = r.body.quests;
    }
    advance(DAY - 8 * 131_000);
    return last;
  }
  const lives = [];
  for (let d = 1; d <= 6; d++) { const q = await fullDay(); assert.equal(q.rec.streak.count, d, "streak day " + d); lives.push(q.rec.lives); }
  assert.deepEqual(lives, [0, 0, 1, 1, 1, 3]);   // day 3: +1, day 6: +2

  // saved to the account: a fresh sign-in on any device sees it
  const again = await login("acct-streak");
  const saved = await call("GET", "/api/quests", null, again.body.token);
  assert.equal(saved.body.rec.lives, 3);
  assert.equal((await call("GET", "/api/quests")).status, 401);

  // lives spent in a run come off the account
  const { body: s } = await call("POST", "/api/run/start", { pilot: "rookie" }, me.token);
  advance(60_000);
  const spent = await call("POST", "/api/run/finish", { runId: s.runId, meters: 100, durationMs: 50_000, bankLivesUsed: 2, livesUsed: 2 }, me.token);
  assert.equal(spent.body.quests.rec.lives, 1);

  // skip a whole day: the streak starts again from day 1, banked lives stay
  advance(2 * DAY);
  const q = await fullDay();
  assert.equal(q.rec.streak.count, 1);
  assert.equal(q.rec.lives, 1);
});

