// Signs Skimlark run tickets for the on-chain arcade realm (gno.land/r/.../arcade).
// The server calls signTicket() after it has checked a run; the player submits the ticket and signature
// from their own wallet with SubmitRun(ticket, sig). The realm verifies the signature with the referee key.
import crypto from "node:crypto";

// REFEREE_SEED: 32 random bytes as 64 hex characters. Keep it secret (a Vercel environment variable).
export function refereeFromSeed(seedHex) {
  const seed = Buffer.from(seedHex || "", "hex");
  if (seed.length !== 32) throw new Error("REFEREE_SEED must be 64 hex characters");
  // PKCS#8 wrapper for a raw ed25519 seed
  const der = Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), seed]);
  const privateKey = crypto.createPrivateKey({ key: der, format: "der", type: "pkcs8" });
  const publicHex = crypto.createPublicKey(privateKey).export({ format: "der", type: "spki" }).subarray(-32).toString("hex");
  return { privateKey, publicHex };
}

const WORD = /^[A-Za-z0-9_-]+$/;

export function makeTicket({ chainId, player, runId, meters, nearMisses, pilot }) {
  if (!/^g1[0-9a-z]{38}$/.test(player)) throw new Error("bad player address");
  if (!WORD.test(runId) || runId.length < 8 || runId.length > 64) throw new Error("bad run id");
  if (!WORD.test(pilot) || pilot.length > 16) throw new Error("bad pilot");
  if (!WORD.test(chainId)) throw new Error("bad chain id");
  return ["skimlark", "v1", chainId, player, runId, Math.floor(meters), Math.floor(nearMisses), pilot].join(":");
}

export function signTicket(referee, fields) {
  const ticket = makeTicket(fields);
  const sig = crypto.sign(null, Buffer.from(ticket), referee.privateKey).toString("hex");
  return { ticket, sig };
}

// Quick fixture generator: node server/ticket.mjs <seedHex> <chainId> <player> <runId> <meters> <nearMisses> <pilot>
if (import.meta.url === `file://${process.argv[1]}`) {
  const [seed, chainId, player, runId, meters, nearMisses, pilot] = process.argv.slice(2);
  const ref = refereeFromSeed(seed);
  console.log(JSON.stringify({ referee: ref.publicHex, ...signTicket(ref, { chainId, player, runId, meters: +meters, nearMisses: +nearMisses, pilot }) }));
}
