import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { refereeFromSeed, signTicket, makeTicket } from "../server/ticket.mjs";

const seed = "11".repeat(32);
const alice = "g1v9kxjcm9ta047h6lta047h6lta047h6lzd40gh";
const DAY = 20794;

test("matches the fixture the Gno filetest submits (same text, same signature)", () => {
  const ref = refereeFromSeed(seed);
  assert.equal(ref.publicHex, "d04ab232742bb4ab3a1368bd4615e4e6d0224ab71a016baf8520a332c9778737");
  const { ticket, sig } = signTicket(ref, { chainId: "dev", player: alice, runId: "run-alice-1", meters: 1200, nearMisses: 4, pilot: "rookie",
    day: DAY, days: [DAY], questStreak: 1, quests: [{ id: "e-fly-800", family: "flyer" }, { id: "e-near-2", family: "swoosh" }] });
  assert.equal(ticket, "skimlark:v2:dev:g1v9kxjcm9ta047h6lta047h6lta047h6lzd40gh:run-alice-1:1200:4:rookie:0:1:20794:1:20794:e-fly-800.flyer,e-near-2.swoosh");
  assert.equal(sig, "25f18db588fdfe1020f8d5d9cf1742c9eea4222afc95823240aae3c34c92c9a62f4273ca1a5a2faadd56dc2cd20bef7eab7c2adf014f1b0dd38b84dad96ad002");
  const pub = crypto.createPublicKey({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(ref.publicHex, "hex")]), format: "der", type: "spki" });
  assert.ok(crypto.verify(null, Buffer.from(ticket), pub, Buffer.from(sig, "hex")));
});

test("refuses fields that would break the ticket format", () => {
  const base = { chainId: "dev", player: alice, runId: "run-alice-1", meters: 1, nearMisses: 0, pilot: "ace" };
  assert.throws(() => makeTicket({ ...base, player: "not-an-address" }));
  assert.throws(() => makeTicket({ ...base, runId: "a:b:cdefgh" }));
  assert.throws(() => makeTicket({ ...base, runId: "short" }));
  assert.throws(() => makeTicket({ ...base, pilot: "two words" }));
  assert.throws(() => makeTicket({ ...base, quests: [{ id: "a:b", family: "flyer" }] }));
  assert.throws(() => makeTicket({ ...base, quests: [{ id: "e-fly-800", family: "fly.er" }] }));
  assert.throws(() => makeTicket({ ...base, meters: -1 }));
  assert.throws(() => refereeFromSeed("abcd"));
  assert.equal(makeTicket({ ...base, meters: 12.9 }), "skimlark:v2:dev:" + alice + ":run-alice-1:12:0:ace:0:1:0:0:-:-");
  // repeated days and quests are sent once
  assert.match(makeTicket({ ...base, day: 5, days: [4, 5, 5], quests: [{ id: "e-a-1", family: "flyer" }, { id: "e-a-1", family: "flyer" }] }), /:4,5:e-a-1\.flyer$/);
});
