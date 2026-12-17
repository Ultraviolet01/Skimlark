// The whole backend, independent of where it runs: handle(Request) -> Response.
// api/index.mjs runs it as a Vercel Function, server/dev.mjs runs it locally.
import crypto from "node:crypto";
import { verifyAdenaProof } from "./adena.mjs";
import { refereeFromSeed, signTicket } from "./ticket.mjs";
import Traits from "../public/js/traits.js";
import Sim from "../public/js/sim.js";
import Quests from "../public/js/quests.js";
import { mutate } from "./store.mjs";

const NAME_RE = /^[A-Za-z][A-Za-z0-9_]{2,15}$/;

export class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }

const DAY = 86_400_000;
const TOKEN_TTL = 365 * DAY;
const RUN_TTL = 2 * 3_600_000;       // a run token is good for 2 hours
const CLOCK_SLACK = 3000;
const BOARD_SIZE = 50;

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

const PILOTS = ["rookie", "blaster", "ace"];

// replay: the run replay (tests of quest bookkeeping can stand in a simpler one)
export function createApp({ store, secret, now = Date.now, env = process.env, replay = Sim.replay }) {
  if (!secret) throw new Error("SESSION_SECRET is required");
  // Gno.land settings: which network players sign in on, and the arcade realm that keeps the on-chain Ranks
  const CHAIN_ID = env.GNO_CHAIN_ID || "dev";
  const GNO_RPC = env.GNO_RPC || "";
  const REALM = env.GNO_REALM || "";
  const GNOWEB = env.GNO_WEB || "";
  const referee = env.REFEREE_SEED ? refereeFromSeed(env.REFEREE_SEED) : null;

  // ---- tokens: signed, so any server instance can check them without a database ----
  const sign = (payload) => {
    const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
    return body + "." + crypto.createHmac("sha256", secret).update(body).digest("base64url");
  };
  const open = (token, kind) => {
    if (typeof token !== "string" || !token.includes(".")) return null;
    const [body, sig] = token.split(".");
    const good = crypto.createHmac("sha256", secret).update(body).digest();
    const got = Buffer.from(sig || "", "base64url");
    if (got.length !== good.length || !crypto.timingSafeEqual(got, good)) return null;
    try {
      const p = JSON.parse(Buffer.from(body, "base64url").toString());
      return p && p.k === kind && p.exp > now() ? p : null;
    } catch { return null; }
  };
  const bearer = (req) => (req.headers.get("authorization") || "").replace(/^Bearer /, "");
  const who = (req) => { const p = open(bearer(req), "pilot"); return p ? p.id : null; };
  const needPilot = (req) => { const id = who(req); if (!id) throw new HttpError(401, "Connect your Adena wallet first"); return id; };
  const body = async (req) => { try { return await req.json(); } catch { throw new HttpError(400, "Send JSON"); } };

  const pilotKey = (id) => "pilot/" + id;
  const clean = (s) => (typeof s === "string" ? s.trim() : "");

  // ---- accounts: Adena wallet sign-in, then a pilot name ----
  // 1. The game asks for a challenge for its wallet address. 2. Adena signs that exact text (SignArbitrary: nothing is
  // broadcast and it costs nothing). 3. The server checks the signature belongs to that address on this chain.
  // The pilot id is the wallet address itself, so the server's records and the on-chain Ranks line up.
  const ADDR_RE = /^g1[02-9ac-hj-np-z]{38}$/;
  const CHALLENGE_TTL = 5 * 60_000;
  const challengeText = (address, token) => "Sign in to Skimlark\n\nWallet: " + address + "\nNetwork: " + CHAIN_ID +
    "\n\nThis only proves you own this wallet. It sends nothing and costs nothing.\n\nCode: " + token;
  async function challenge(req) {
    const address = clean(new URL(req.url).searchParams.get("address"));
    if (!ADDR_RE.test(address)) throw new HttpError(400, "That isn't a Gno.land address");
    const token = sign({ k: "chal", a: address, n: crypto.randomBytes(9).toString("base64url"), exp: now() + CHALLENGE_TTL });
    return { message: challengeText(address, token), token, chainId: CHAIN_ID };
  }
  async function signIn(req) {
    const { token, proof } = await body(req);
    const c = open(token, "chal");
    if (!c) throw new HttpError(401, "The sign-in request expired. Try again.");
    const u = new URL(req.url), fh = req.headers.get("x-forwarded-host"), fp = req.headers.get("x-forwarded-proto");
    const origin = (fp ? fp + ":" : u.protocol) + "//" + (fh || u.host);
    if (!verifyAdenaProof(proof, { signer: c.a, chainId: CHAIN_ID, data: challengeText(c.a, token), origin })) {
      throw new HttpError(401, "The wallet signature didn't match. Make sure Adena is on " + CHAIN_ID + " and try again.");
    }
    const used = "chal/" + crypto.createHash("sha256").update(token).digest("hex").slice(0, 32);
    if (!(await store.create(used, 1))) throw new HttpError(409, "That sign-in was already used. Try again.");
    const id = c.a;
    const rec = (await store.read(pilotKey(id))).value;
    return { token: sign({ k: "pilot", id, exp: now() + TOKEN_TTL }), address: id, name: rec?.name || null, best: rec?.best || 0 };
  }
  async function setName(req) {
    const id = needPilot(req);
    const { name } = await body(req);
    const n = clean(name);
    if (!NAME_RE.test(n)) throw new HttpError(400, "Pilot names are 3 to 16 letters, numbers or underscores, starting with a letter");
    const key = "uname/" + n.toLowerCase();
    if (!(await store.create(key, id)) && (await store.read(key)).value !== id) throw new HttpError(409, "That pilot name is taken");
    const rec = await mutate(store, pilotKey(id), (r) => ({ ...r, name: n }), { best: 0 });
    return { name: n, best: rec.best, token: sign({ k: "pilot", id, exp: now() + TOKEN_TTL }) };
  }
  const questKey = (id) => "quest/" + id;
  const blankQuest = () => ({ quest: null, badges: null, streak: null, log: null, lives: 0, pin: null });
  // The signed-in pilot's saved quests, badges, streak and banked streak lives
  async function getQuests(req) {
    const id = needPilot(req);
    return { rec: (await store.read(questKey(id))).value || blankQuest() };
  }
  async function pinBadge(req) {
    const id = needPilot(req);
    const { badge } = await body(req);
    const rec = await mutate(store, questKey(id), (v) => {
      if (badge != null && (typeof badge !== "string" || Quests.tierIndex(badge, v.badges && v.badges[badge]) < 0)) throw new HttpError(400, "You haven't earned that badge yet");
      return { ...v, pin: badge ?? null };
    }, blankQuest());
    return { pin: rec.pin };
  }
  const config = async () => ({ chainId: CHAIN_ID, rpc: GNO_RPC || null, realm: REALM || null, gnoweb: GNOWEB || null, onChain: !!(referee && REALM) });

  // ---- runs (same calls the game has always made: start, fly, finish) ----
  async function startRun(req) {
    const id = needPilot(req);
    if (!(await store.read(pilotKey(id))).value?.name) throw new HttpError(403, "Pick a pilot name first");
    const { pilot } = await body(req);
    const p = PILOTS.includes(pilot) ? pilot : "rookie";
    // Streak lives in stock at take-off: the replay starts with exactly these
    const bank = Math.max(0, Math.floor((await store.read(questKey(id))).value?.lives || 0));
    // The run id is a signed ticket (who, which pilot, when, a random nonce). Its hash seeds the run's simulation, so
    // the layout of rocks and pickups is the server's choice, and any server instance can replay the run later.
    const runId = sign({ k: "run", id, p, bank, n: crypto.randomBytes(9).toString("base64url"), t0: now(), exp: now() + RUN_TTL });
    return { runId, seed: Sim.seedOf(runId), bank };
  }
  async function flyRun(req) {
    needPilot(req);
    return {};   // the run time is checked against the ticket's start time, which can only be earlier than take-off
  }

  async function finishRun(req) {
    const id = needPilot(req);
    const b = await body(req);
    const { runId } = b;
    const r = open(runId, "run");
    if (!r) throw new HttpError(404, "Run session not found or expired");
    if (r.id !== id) throw new HttpError(403, "This run belongs to another pilot");
    const runKey = "done/" + crypto.createHash("sha256").update(runId).digest("hex").slice(0, 32);
    if (!(await store.create(runKey, 1))) throw new HttpError(409, "This run was already submitted");
    const reject = (reason) => ({ status: "rejected", reason, meters: 0 });
    // The referee doesn't take the game's word for anything: it replays the run from its seed and the recorded
    // steering, tick by tick, with the same simulation the game ran (public/js/sim.js). Distance, near misses,
    // Stardust, power-ups and lives all come from that replay. A run can't have more ticks than the session had time.
    const maxTicks = Math.ceil(((now() - r.t0 + CLOCK_SLACK) / 1000) * Sim.HZ);
    const rep = replay({ seed: Sim.seedOf(runId), bank: r.bank || 0, inputs: b.inputs, maxTicks });
    if (!rep) return reject("The run's recorded inputs are missing, malformed, or longer than the session existed");
    const { meters, durationMs } = rep;
    if (Number.isInteger(b.meters) && b.meters !== meters) console.warn("run replay differs from the game's claim", { claimed: b.meters, replayed: meters });

    // Quests, badges, the streak and streak lives are kept per pilot account, so they follow the player to any device.
    const run = { meters, durationMs, stardust: rep.stardust, powerups: rep.powerups, horns: rep.horns, nearMisses: Math.min(rep.nearMisses, Traits.maxNearMisses(meters)), livesUsed: rep.livesUsed };   // (the realm's own cap)
    // Points: 1 per metre + 50 per near miss (the game's own rule, from traits.js)
    const points = Traits.computeScore(meters, run.nearMisses);
    let earned = null;
    const qrec = await mutate(store, questKey(id), (v) => {
      const spent = Math.min(v.lives || 0, rep.bankLivesUsed);
      const out = Quests.progressRun({ ...v, lives: (v.lives || 0) - spent }, Quests.runStats(run), now());
      earned = out.result;
      return { ...out.rec, pin: v.pin || null };
    }, blankQuest());

    const rec = await mutate(store, pilotKey(id), (v) => (points > (v.best || 0) ? { ...v, best: points } : undefined), { best: 0 });
    const name = rec.name || "Pilot";
    const board = await mutate(store, "board", (b) => {
      const i = b.findIndex((e) => e.id === id);
      if (i >= 0 && b[i].points >= points) return undefined;   // not a new best: the board keeps the old entry
      if (i >= 0) b.splice(i, 1);
      b.push({ id, name, pilot: r.p, points, meters, at: now() });
      b.sort((a, c) => c.points - a.points || a.at - c.at);
      return b.slice(0, 100);
    }, []);
    const rank = board.findIndex((e) => e.id === id) + 1 || null;
    // A ticket the player can submit from their own wallet to the arcade realm, which checks this signature on-chain
    let chain = null;
    if (referee && REALM && meters > 0) {
      const day = Quests.dayNumber(now());
      chain = { realm: REALM, ...signTicket(referee, {
        chainId: CHAIN_ID, player: id, runId: runKey.slice(5), meters, nearMisses: run.nearMisses, pilot: r.p,
        livesUsed: run.livesUsed, zone: Traits.zoneAt(meters).number, day,
        questStreak: Quests.currentStreak(qrec.streak, now()),
        days: qrec.days || [day],
        quests: (qrec.recent || []).map((e) => ({ id: e.q, family: e.f })),
      }) };
    }
    return { status: "validated", meters, points, nearMisses: run.nearMisses, rank, best: rec.best, quests: { result: earned, rec: qrec }, chain };
  }

  async function leaderboard(req) {
    const b = (await store.read("board")).value || [];
    const entry = (e, rank) => ({ rank, username: e.name, pilot: e.pilot, points: e.points, meters: e.meters, submittedAt: e.at });
    const id = who(req);
    let me = null;
    if (id) {
      const i = b.findIndex((e) => e.id === id);
      me = i >= 0 ? entry(b[i], i + 1) : { rank: null, username: (await store.read(pilotKey(id))).value?.name || null };
    }
    return { entries: b.slice(0, BOARD_SIZE).map((e, k) => entry(e, k + 1)), me };
  }

  // ---- router ----
  const routes = {
    "GET /api/config": config,
    "GET /api/auth/challenge": challenge,
    "POST /api/auth/adena": signIn,
    "POST /api/pilot": setName,
    "POST /api/run/start": startRun,
    "POST /api/run/fly": flyRun,
    "POST /api/run/finish": finishRun,
    "GET /api/quests": getQuests,
    "POST /api/quests/pin": pinBadge,
    "GET /api/leaderboard": leaderboard,
  };

  async function handle(req) {
    const url = new URL(req.url);
    const fn = routes[req.method + " " + url.pathname];
    if (!fn) return json({ error: "Not found" }, 404);
    try { return json(await fn(req)); }
    catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: "Something went wrong" }, 500);
    }
  }

  return { handle };
}
