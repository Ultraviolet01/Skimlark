# Skimlark

**A 3D space-dodge game where every run is refereed, signed, and saved on Gno.land.**

Pick a pilot, fly through five zones, scrape past asteroids for bonus points, keep a daily streak and work through
six months of quests. Connect an **Adena** wallet and every finished run is saved to Skimlark's `arcade` realm, which
checks each run itself and keeps the public Ranks, pilot cards, quests and 26 badges on-chain.

| | |
|---|---|
| **Play** | https://skimlark.vercel.app |
| **Realm (testnet `onyx-1`)** | https://latest.testnets.gno.land/r/g1yxs2c8n6hduxna60qll6774clduk3pvfwn660s/arcade (path: `gno.land/r/g1yxs2c8n6hduxna60qll6774clduk3pvfwn660s/arcade`) |
| **Deploy tx** | `tv9mx/ehAFhe24GYmRQyJGGL6JykkiBxw0TXSzd+vqE=` (block 1,675,529) |
| **Realm (mainnet `gnoland-1`)** | https://gno.land/r/g1yxs2c8n6hduxna60qll6774clduk3pvfwn660s/arcade, same code as the testnet realm, enabled after the GPAS review. Played from the mainnet game below; first run on-chain: Felix, 2,215 points. |
| **Play on mainnet** | https://skimlark-mainnet.vercel.app (same game, saves to the mainnet realm; needs a little mainnet GNOT for the save) |
| **Mainnet deploy tx** | `HvGvaRUcYs/JPqSb1Pay5G4WLTNDP7um35TDlDeTvlY=` (block 2,328,845) |
| **Realm admin** | `g1exp9dk6dlmsjchf2ppyet6h8w2derp6p45292d` |
| **Code** | https://github.com/Ultraviolet01/Skimlark |
| **Demo video** | Under 2 minutes, linked on the DoraHacks submission |

> **Short description:** Skimlark is an arcade space-dodge game whose leaderboard lives in a Gno realm. A server
> referee replays each run from its recorded steering and signs a ticket; the player's own Adena wallet submits it; the
> realm verifies the signature, chain, owner and replay itself, then updates the on-chain Ranks, quests and badges.

---

## Submission checklist (Gnome Tavern)

| Requirement | Where |
|---|---|
| Live deployment on the Gno.land testnet | Realm above, on `onyx-1`; game at https://skimlark.vercel.app |
| Public code repository | this repo |
| A genuine Gno component | `realm/`: ~880 lines of Gno, a stateful realm with crossing functions, ed25519 verification, AVL storage, events and `Render` pages |
| README explaining what it does and how to use it | this file |
| Demo video | Linked on the DoraHacks submission |
| Name without the "Gno" prefix | Skimlark |

## How to play (2 minutes)
1. Open **https://skimlark.vercel.app**, pick a pilot (Rookie, Blaster or Ace) and press **CONNECT & PLAY**. A wallet
   is needed to fly, because every run is saved on-chain.
2. Steer with the mouse, touch or arrow keys. Dodge asteroids and debris; the speed keeps rising.
   - **1 metre = 1 point**, and every **near miss** (scraping past a rock) is **+50**.
   - **Stardust**: every 100 is an extra life. **Power-ups**: Dash, Magnet, Slow-mo, Nova, Radar, Mystery box.
   - **Zones**: Outer Space → Asteroid Belt → Galactic Drift → Deep Space → Milky Way, then the loop gets longer.
3. Tap **Connect** (top right). Adena opens straight away: approve the free sign-in message (nothing is sent to the
   chain). You get a pilot name, and you can tap it to change it.
4. Get test GNOT at https://faucet.gno.land (switch Adena to the testnet).
5. Fly a run. When it ends, Adena asks you to approve the save: your wallet calls `SubmitRun` on the realm. If you
   decline, **Save on-chain** stays on the game-over card to retry.
6. Open **Ranks**: it reads live from the realm ("ON GNO.LAND"). **Quests** shows dailies, the weekly, your streak and
   badges.

## What makes it interesting on Gno.land

### 1. The realm referees the leaderboard itself
A browser can be tampered with, so the game's own report of a score is never used. Instead the referee **replays the
run** (see below) and signs a **ticket** for what the replay flew, with its ed25519 referee key. The player's own wallet
submits it, and the realm (`SubmitRun`) refuses it unless:

| The realm checks | So it stops |
|---|---|
| the ed25519 signature matches the referee key | scores edited after the referee signed them, or tickets not made by the referee |
| the ticket's player is the calling wallet (`cur.Previous().Address()`) | submitting someone else's run |
| the ticket's chain ID is this chain (`runtime.ChainID()`) | replaying testnet runs on mainnet |
| the run ID was never seen | submitting a run twice |
| near misses ≤ metres/5 + 3, zone, lives, day ranges | impossible numbers |

The realm recomputes the points, then updates the pilot's best run, totals, streak and badges, and emits a `run` event.

**The replay: a score has to be flown.** Everything that decides a score (steering, rocks, collisions, near misses,
pickups, lives, distance) is one deterministic simulation, `public/js/sim.js`, run by the browser to play and by the
server to check. It uses a seeded random generator and fixed 60 Hz ticks, and only `+ − × ÷` and `√` touch the
numbers, which IEEE 754 makes bit-identical in every JavaScript engine.

1. **The server picks the layout.** Starting a run returns a signed run ID; its hash seeds the simulation, so the
   rocks and pickups are the server's choice and every run has a different layout.
2. **The game records the steering.** Each tick, it stores where the player steered the rocket (in 1/64 units).
   The log is delta-coded and run-length packed: about 1.5 KB per minute of flight.
3. **The referee replays it.** On finish, the server runs the same simulation with the same seed and inputs, tick by
   tick, and takes the distance, near misses, Stardust, power-ups and lives from the replay. Numbers the game sends are
   ignored. The simulation caps how far the rocket moves per tick, so a log can't teleport it. A log can't hold more
   ticks than the session has existed. Inputs recorded on one layout are scored against this run's rocks.

So calling the API directly gets you nothing the game wouldn't: the only way to a big score is a log of steering that
actually survives this run's rocks. Tested in `test/server.test.mjs` (inflated claims, borrowed and over-long logs) and
in the browser test, where a real mouse-steered run and the server's replay agree to the metre.

**What remains.** Like any game, a program that plays well itself (an aimbot reading the page) could fly a real run.
Seeds are known once a run starts, so that bot would still have to dodge in real time, within the session's clock.

### 2. Six months of quests and 26 badges, on-chain
Quests run from Dec 2026 to Jun 2027: 3 dailies (easy, medium, hard) and 1 weekly, never repeating. Each ticket also
carries the quests finished in the last 7 days and the days played; the realm stores each quest once per pilot.

Every badge has Bronze, Silver, Gold and Platinum tiers, worked out by the realm:
- **Quest families:** Long Hauler, Mileage Master, Stardust Collector, Power Pilot, Horn Hunter, Daredevil,
  Steady Hands, Flight Time, Frequent Flyer, Dedicated
- **Skill feats:** Grazer (near misses in a run), Ghost Run (distance without a life), Hairsbreadth (near misses per km)
- **Zones:** Explorer (zones reached), Loop the Loop (past the Milky Way)
- **Season:** a badge for each month Dec 2026 to Jun 2027, plus Full Season
- **On-chain:** Streak, On-chain Pilot (runs saved), Top Gun (best rank ever)

Tier thresholds are written once in `public/js/quests.js`; `node scripts/gen-badges.mjs` generates
`realm/badges_gen.gno` from them, and a test fails if the two drift.

### 3. Readable from anywhere
- `Render("")` is the Ranks page in gnoweb; `Render("pilot/<address>")` is a pilot card with best run, streak, rank,
  quests and the badge table.
- Read-only functions for apps and other realms: `Top(n)`, `BestOf`, `RankOf`, `StreakOf`, `RunsOf`, `MetersOf`,
  `BadgesOf`, `QuestsDoneOf`, `PilotCount`.
- The game's own Ranks screen calls `Top(100)` over the chain's RPC (`vm/qeval`), with the server's board only as a
  fallback.
- Admin (the owner's wallet): `SetReferee`, `SetPaused`, `TransferAdmin`.

## How it fits together

```mermaid
flowchart TB
    subgraph Browser["Player's browser"]
        Game["Game<br/>three.js, quests, Ranks"]
        Adena["Adena wallet"]
    end
    subgraph Realm["Gno.land realm: arcade (the source of truth)"]
        Submit["SubmitRun(ticket, sig)<br/>checks signature, chain, caller<br/>and run id (no replays)"]
        State[("Ranks, pilots,<br/>quests, 26 badges<br/>(AVL trees)")]
        Read["Top(n) and Render(path)<br/>public reads"]
        Submit --> State
        State --> Read
    end
    subgraph Vercel["Vercel (helper, not the authority)"]
        Api["Referee API<br/>replays runs,<br/>signs tickets"]
        Redis[("Upstash Redis<br/>sessions, streak lives")]
        Api <--> Redis
    end
    Game -- "1. Connect: sign a free message" --> Adena
    Game -- "2. start run, finish run with steering log" --> Api
    Api -- "3. seed, then replayed points + signed ticket" --> Game
    Game -- "4. auto-save" --> Adena
    Adena == "5. SubmitRun" ==> Submit
    Read == "6. Top(100) via RPC" ==> Game
```

| What | Where |
|---|---|
| The realm | `realm/arcade.gno` (runs, tickets, admin), `badges.gno`, `badges_gen.gno`, `render.gno` |
| Replay tests | `test/server.test.mjs`, `test/pilot.mjs` (an autopilot that flies real runs through the simulation) |
| Realm tests | `realm/arcade_test.gno`, `realm/filetests/z_arcade_filetest.gno` (a full session: forged, replayed, wrong-chain and stolen tickets refused) |
| The run's simulation (shared by the game and the referee's replay) | `public/js/sim.js` |
| Game drawing, quests, UI | `public/js/` (`game.js`, `pickups.js`, `quests.js`, `ui.js`) |
| Adena (connect, sign, `DoContract`, RPC reads) | `public/js/wallet.js` |
| Referee API and tickets | `server/core.mjs`, `server/ticket.mjs`, `server/adena.mjs` (ADR-036 signature check) |
| Storage | `server/store.mjs` (Upstash Redis with compare-and-swap) |

**Why a database as well?** Redis holds sign-in challenges, run sessions (the referee must see a run start before it
signs its end) and streak lives, which are spent during play. Everything that counts as proof (scores, quests,
badges, ranks) is in the realm.

## Quality and testing
- **Realm:** `gno test` unit tests plus an end-to-end filetest that plays a whole session against the realm;
  `gno lint` clean. It was also run on a local `gnodev` chain with real `gnokey` transactions before the testnet deploy.
- **JavaScript:** 26 tests (`npm test`): API, storage, the referee's replay (exact match, forged, stolen and over-long logs refused), Vercel entry, Adena signature check against Adena's own SDK
  output, tickets matching the realm's fixtures, quests and badges.
- **Browser:** `test/e2e.mjs` plays the real game in Chromium with a stand-in Adena that signs with a real key:
  connect, fly, check that the server's replay equals the run the game flew, auto-save (checks the exact `SubmitRun` message), Ranks, quests, disconnect.

## Roadmap (after the hackathon)
- A GRC721 trophy for Platinum badges, and season 2 quests.
- Weekly tournaments with GNOT prize pools paid by the realm.
- A small SDK so other games can reuse the referee + ticket pattern.

## Run locally
```
npm install
npm run dev              # http://localhost:3000 (in-memory store; GNO_CHAIN_ID defaults to dev)
npm test                 # API, storage, Vercel entry, Adena sign-in, ticket and quest tests
cd realm && gno test -v . # the Gno realm: unit tests + an end-to-end filetest
CHROME=/path/to/chromium node test/e2e.mjs    # browser test with a stand-in Adena that signs with a real key
```

## Deploy on Vercel
1. Import the repo in Vercel. `vercel.json` already sets it up: no framework, no build, static files from `public/`,
   and every `/api/*` request goes to the function in `api/index.mjs`.
2. **Storage:** in the project, open Storage, add **Upstash for Redis** from the Marketplace and connect it. That sets
   `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
3. **Environment variables** (see `.env.example`):
   - `SESSION_SECRET`: a long random string (secret)
   - `GNO_CHAIN_ID`, `GNO_REALM`, `GNO_RPC`, `GNO_WEB`, `REFEREE_SEED` (secret): see "Deploy the realm" below
4. Deploy. Without the Gno settings the game still works, without saving on-chain.

## Deploy the realm
1. Set `InitialAdmin` in `realm/arcade.gno` to your wallet, and `InitialReferee` to the public key of your
   `REFEREE_SEED` (`node -e "import('./server/ticket.mjs').then(m=>console.log(m.refereeFromSeed(process.argv[1]).publicHex))" <seed>`).
2. Set the `module` in `realm/gnomod.toml` to `gno.land/r/<deployer-address>/arcade`.
3. Deploy:
   ```sh
   cd realm
   gnokey maketx addpkg -pkgpath "gno.land/r/<deployer-address>/arcade" -pkgdir . \
     -gas-fee 10000000ugnot -gas-wanted 60000000 -chainid onyx-1 \
     -remote https://rpc.latest.testnets.gno.land:443 -broadcast <key>
   ```
4. Set `GNO_REALM` on Vercel and redeploy.
