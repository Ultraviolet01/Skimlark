import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server/core.mjs";
import { memoryStore } from "../server/store.mjs";
import { testWallet } from "./wallet.mjs";
import { refereeFromSeed } from "../server/ticket.mjs";
import crypto from "node:crypto";
import { fly, Sim } from "./pilot.mjs";

// For tests of quest and points bookkeeping: a stand-in replay that reads the run's numbers straight from "inputs".
// (The real replay, with the game's simulation, is tested on its own below.)
const statsReplay = ({ inputs }) => ({ meters: 0, nearMisses: 0, durationMs: 1000, stardust: 0, powerups: 0, horns: 0, livesUsed: 0, bankLivesUsed: 0, ...JSON.parse(inputs) });
const stats = (o) => JSON.stringify(o);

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
  const st = (await call("POST", "/api/run/start", { pilot: "ace" }, p.token)).body;
  const runId = st.runId;
  const flown = fly(st.seed, { ticks: 60 * 29 });
  advance(30_000);
  const f = (await call("POST", "/api/run/finish", { runId, inputs: flown.inputs }, p.token)).body;
  assert.equal(f.status, "validated");
  assert.equal(f.meters, flown.result.meters);
  const parts = f.chain.ticket.split(":");
  assert.equal(parts.length, 14);
  assert.deepEqual([parts[0], parts[1], parts[2], parts[3], parts[5], parts[6], parts[7], parts[8], parts[9]], ["skimlark", "v2", "dev", p.address, String(flown.result.meters), String(f.nearMisses), "ace", "0", "1"]);
  assert.equal(parts[12], parts[10]);   // the days flown this week: just today
  assert.match(parts[4], /^[0-9a-f]{32}$/);
  assert.equal(f.chain.realm, "gno.land/r/g1x/arcade");
  const pub = Buffer.from(refereeFromSeed(seed).publicHex, "hex");
  const key = crypto.createPublicKey({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), pub]), format: "der", type: "spki" });
  assert.ok(crypto.verify(null, Buffer.from(f.chain.ticket), key, Buffer.from(f.chain.sig, "hex")));
  // without the referee settings, no ticket
  const off = setup();
  const q = await off.join("chain-2", "Orbit2");
  const s2 = (await off.call("POST", "/api/run/start", { pilot: "ace" }, q.token)).body;
  off.advance(30_000);
  assert.equal((await off.call("POST", "/api/run/finish", { runId: s2.runId, inputs: fly(s2.seed, { ticks: 600 }).inputs }, q.token)).body.chain, null);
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

test("the referee replays every run: the score is what was flown, not what the game claims", async () => {
  const { call, join, advance } = setup();
  const me = await join("acct-Zippy", "Zippy");
  const start = async (pilot = "rookie") => (await call("POST", "/api/run/start", { pilot }, me.token)).body;
  const finish = async (body) => call("POST", "/api/run/finish", body, me.token);

  // A real flight: the server replays it to the same distance the game saw, and ranks it
  // (the autopilot isn't perfect: take the first layout it survives for 40 s, as a skilled player would)
  let s1, good;
  do { s1 = await start(); good = fly(s1.seed, { ticks: 60 * 40 }); } while (good.result.dead);
  assert.equal(s1.seed, Sim.seedOf(s1.runId));
  advance(41_000);
  const ok = await finish({ runId: s1.runId, inputs: good.inputs, meters: good.result.meters });
  assert.equal(ok.body.status, "validated");
  assert.equal(ok.body.meters, good.result.meters);
  assert.ok(ok.body.meters > 300);
  assert.equal(ok.body.rank, 1);
  // the same run twice: refused
  assert.equal((await finish({ runId: s1.runId, inputs: good.inputs })).status, 409);

  // Claiming a big score changes nothing: the replay crashes where the flight crashed
  const s2 = await start("blaster");
  const crash = fly(s2.seed, { mode: "still", ticks: 60 * 60 });
  advance(60_000);
  const claimed = await finish({ runId: s2.runId, inputs: crash.inputs, meters: 50_000, nearMisses: 900, stardust: 9999 });
  assert.equal(claimed.body.status, "validated");
  assert.equal(claimed.body.meters, crash.result.meters);
  assert.ok(crash.result.dead && claimed.body.meters < 1000, "a crashing run stays short whatever the game says");

  // A flight recorded on another run's layout is scored on this run's rocks, not the ones it was flown on
  const s3 = await start();
  advance(41_000);
  const r3 = await finish({ runId: s3.runId, inputs: good.inputs });
  assert.equal(r3.body.meters, Sim.replay({ seed: s3.seed, bank: 0, inputs: good.inputs }).meters);

  // Longer than the session existed, malformed, or missing: rejected
  const s4 = await start();
  const thirty = new Array(60 * 30).fill(0);   // 30 seconds of ticks, sent after only 10 seconds
  advance(10_000);
  assert.equal((await finish({ runId: s4.runId, inputs: Sim.encode(thirty, thirty) })).body.status, "rejected");
  const s5 = await start();
  advance(5_000);
  assert.equal((await finish({ runId: s5.runId, inputs: "not base64!" })).body.status, "rejected");
  const s6 = await start();
  advance(5_000);
  assert.equal((await finish({ runId: s6.runId, meters: 300, durationMs: 4000 })).body.status, "rejected");

  const board = await call("GET", "/api/leaderboard", null, me.token);
  assert.equal(board.body.entries.length, 1);
  assert.equal(board.body.entries[0].username, "Zippy");
  assert.equal(board.body.me.points, Math.max(ok.body.points, claimed.body.points, r3.body.points || 0));
});

test("replay is exact: the browser's run and the server's replay agree to the tick", () => {
  for (const seed of [7, 99, 123456]) {
    const run = fly(seed, { ticks: 60 * 45 });
    const again = Sim.replay({ seed, bank: 0, inputs: run.inputs });
    assert.deepEqual(again, run.result);
    const d = Sim.decode(run.inputs, 1e6);
    assert.deepEqual(d.xs, run.xs); assert.deepEqual(d.ys, run.ys);
  }
  // the steering can't teleport the rocket: a wild input moves it at most one tick's top speed
  const sim = Sim.create({ seed: 1, bank: 0 });
  sim.step(7 * Sim.Q, 4 * Sim.Q);
  assert.ok(sim.state.player.x <= 25 * Sim.DT + 1e-9 && sim.state.player.y <= 20 * Sim.DT + 1e-9);
  assert.equal(Sim.decode("AAAA", 0), null);   // more ticks than allowed: refused
});

test("a worse run does not replace the best", async () => {
  const { call, join, advance } = setup({ replay: statsReplay });
  const me = await join("acct-Steady", "Steady");
  for (const m of [100, 40]) {
    const { body: s } = await call("POST", "/api/run/start", { pilot: "ace" }, me.token);
    advance(6000);
    await call("POST", "/api/run/finish", { runId: s.runId, inputs: stats({ meters: m, durationMs: 6000 }) }, me.token);
  }
  assert.equal((await call("GET", "/api/leaderboard", null, me.token)).body.me.points, 100);
});

test("points: 1 per metre + 50 per near miss, near misses are capped by distance, board ranks by points", async () => {
  const { call, join, advance } = setup({ replay: statsReplay });
  const a = await join("acct-near", "NearMiss");
  const b = await join("acct-far", "FarFlyer");
  const run = async (who, body, ms = 20000) => {
    const { body: s } = await call("POST", "/api/run/start", { pilot: "rookie" }, who.token);
    advance(ms + 100);
    return (await call("POST", "/api/run/finish", { runId: s.runId, inputs: stats({ durationMs: ms, ...body }) }, who.token)).body;
  };
  const r1 = await run(a, { meters: 300, nearMisses: 10 });
  assert.equal(r1.points, 300 + 10 * 50);
  const r2 = await run(b, { meters: 600, nearMisses: 0 }, 60000);   // flew further, but fewer points than 300 m + 10 near misses
  assert.equal(r2.points, 600);
  assert.equal(r2.rank, 2);
  const r3 = await run(b, { meters: 100, nearMisses: 5000 });   // more near misses than the realm allows are capped
  assert.equal(r3.points, 100 + 50 * 23);
  const board = (await call("GET", "/api/leaderboard", null, a.token)).body.entries;
  assert.deepEqual(board.map((e) => [e.username, e.points]), [["FarFlyer", 1250], ["NearMiss", 800]].sort((x, y) => y[1] - x[1]));
});

test("streak: 3 days in a row banks 1 life, 6 days +2, saved to the account; a missed day starts over", async () => {
  const DAY = 86_400_000;
  const SEASON = 20794 * DAY + 3_600_000;   // the first day of the 6-month quest season, an hour in
  const { call, join, login, advance } = setup({ replay: statsReplay }, SEASON);
  const Traits = (await import("node:module")).createRequire(import.meta.url)("../public/js/traits.js");
  const me = await join("acct-streak", "Streaker");
  const metres = Math.floor(Traits.maxPossibleMeters(130));
  // a "full day": enough runs to finish the three dailies and fly well over 5 minutes
  async function fullDay() {
    let last;
    for (let i = 0; i < 8; i++) {
      const { body: s } = await call("POST", "/api/run/start", { pilot: "rookie" }, me.token);
      advance(131_000);
      const r = await call("POST", "/api/run/finish", { runId: s.runId, inputs: stats({ meters: metres, durationMs: 130_000, stardust: 3000, powerups: 100, horns: 20, nearMisses: 300 }) }, me.token);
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
  const spent = await call("POST", "/api/run/finish", { runId: s.runId, inputs: stats({ meters: 100, durationMs: 50_000, bankLivesUsed: 2, livesUsed: 2 }) }, me.token);
  assert.equal(spent.body.quests.rec.lives, 1);

  // skip a whole day: the streak starts again from day 1, banked lives stay
  advance(2 * DAY);
  const q = await fullDay();
  assert.equal(q.rec.streak.count, 1);
  assert.equal(q.rec.lives, 1);
});

