import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { refereeFromSeed, signTicket, makeTicket } from "../server/ticket.mjs";

const seed = "11".repeat(32);
const alice = "g1v9kxjcm9ta047h6lta047h6lta047h6lzd40gh";

test("matches the fixtures the Gno tests use", () => {
  const ref = refereeFromSeed(seed);
  assert.equal(ref.publicHex, "d04ab232742bb4ab3a1368bd4615e4e6d0224ab71a016baf8520a332c9778737");
  const { ticket, sig } = signTicket(ref, { chainId: "dev", player: alice, runId: "run-alice-1", meters: 1200, nearMisses: 4, pilot: "rookie" });
  assert.equal(ticket, "skimlark:v1:dev:" + alice + ":run-alice-1:1200:4:rookie");
  assert.equal(sig, "b4816a9d6de641bab16c4b01d5ff2c5d8691909775b1e5da82e40071bea3c35ce7106052155fb9be6556a2415b5d456d8a92c75a750ef427ba799d9fd87fce01");
  const pub = crypto.createPublicKey({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(ref.publicHex, "hex")]), format: "der", type: "spki" });
  assert.ok(crypto.verify(null, Buffer.from(ticket), pub, Buffer.from(sig, "hex")));
});

test("refuses fields that would break the ticket format", () => {
  const base = { chainId: "dev", player: alice, runId: "run-alice-1", meters: 1, nearMisses: 0, pilot: "ace" };
  assert.throws(() => makeTicket({ ...base, player: "not-an-address" }));
  assert.throws(() => makeTicket({ ...base, runId: "a:b:cdefgh" }));
  assert.throws(() => makeTicket({ ...base, runId: "short" }));
  assert.throws(() => makeTicket({ ...base, pilot: "two words" }));
  assert.throws(() => refereeFromSeed("abcd"));
  assert.equal(makeTicket({ ...base, meters: 12.9 }), "skimlark:v1:dev:" + alice + ":run-alice-1:12:0:ace");
});
