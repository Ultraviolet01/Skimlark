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

const int = (v, what, max = 1e9) => {
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n) || n < 0 || n > max) throw new Error("bad " + what);
  return n;
};

/**
 * Ticket v2, the text the referee signs and the realm checks:
 *   skimlark:v2:<chainId>:<player>:<runId>:<meters>:<nearMisses>:<pilot>:<livesUsed>:<zone>:<day>:<questStreak>:<days>:<quests>
 * days:   UTC day numbers the pilot flew in the last 7 days, comma separated ("-" if none)
 * quests: quests completed in the last 7 days as <questId>.<badgeFamily>, comma separated ("-" if none)
 * The realm ignores days and quests it has already recorded, so sending the last week again is safe.
 */
export function makeTicket({ chainId, player, runId, meters, nearMisses, pilot, livesUsed = 0, zone = 1, day = 0, questStreak = 0, days = [], quests = [] }) {
  if (!/^g1[0-9a-z]{38}$/.test(player)) throw new Error("bad player address");
  if (!WORD.test(runId) || runId.length < 8 || runId.length > 64) throw new Error("bad run id");
  if (!WORD.test(pilot) || pilot.length > 16) throw new Error("bad pilot");
  if (!WORD.test(chainId)) throw new Error("bad chain id");
  const dayList = [...new Set(days.map((d) => int(d, "day", 1e6)))].slice(-7);
  const questList = [...new Set(quests.map((q) => {
    if (!/^[a-z0-9-]{3,40}$/.test(q.id) || !/^[a-z0-9]{2,16}$/.test(q.family)) throw new Error("bad quest");
    return q.id + "." + q.family;
  }))].slice(-40);
  return ["skimlark", "v2", chainId, player, runId, int(meters, "meters"), int(nearMisses, "near misses"), pilot, int(livesUsed, "lives", 99),
    int(zone, "zone", 1000), int(day, "day", 1e6), int(questStreak, "streak", 1e5), dayList.length ? dayList.join(",") : "-",
    questList.length ? questList.join(",") : "-"].join(":");
}

export function signTicket(referee, fields) {
  const ticket = makeTicket(fields);
  const sig = crypto.sign(null, Buffer.from(ticket), referee.privateKey).toString("hex");
  return { ticket, sig };
}

// Fixture generator: node server/ticket.mjs <seedHex> '<fields as JSON>'
if (import.meta.url === `file://${process.argv[1]}`) {
  const [seed, fields] = process.argv.slice(2);
  const ref = refereeFromSeed(seed);
  console.log(JSON.stringify({ referee: ref.publicHex, ...signTicket(ref, JSON.parse(fields)) }));
}
