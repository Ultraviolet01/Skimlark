# Skimlark

A 3D space-dodge game with its Ranks on **Gno.land**. Pick a pilot (Rookie, Blaster or Ace), fly through five zones,
grab stardust and power-ups, dodge close for bonus points, keep your daily streak and climb the Ranks.
Anyone can press PLAY. Connect an **Adena** wallet to be ranked, and save your runs on-chain with one tap: the
`arcade` realm verifies every run itself and keeps a public leaderboard, pilot cards, streaks and badges in gnoweb.

## How the game scores
- **1 metre = 1 point.** A **near miss** is worth **+50**. Ranks are by points.
- The game over card and the share card show distance and points.
- **Streaks:** a streak day counts after 4 minutes of real gameplay. Every 3 days in a row banks 1 streak life
  (n/3 lives, saved on your account); a broken streak starts again from day 1.
- **Quests and badges:** 6 months of non-repeating daily and weekly quests (from 7 Dec 2026), and badges in
  Bronze, Silver, Gold and Platinum tiers.

## How it fits together

```mermaid
flowchart LR
    subgraph Browser["Player's browser"]
        Game["The game<br/>three.js, menus, quests"]
        Adena["Adena wallet"]
    end
    subgraph Vercel["Vercel"]
        Api["API function: the referee<br/>checks the wallet sign-in and every run,<br/>signs run tickets"]
        Redis[("Upstash Redis<br/>pilots, scores,<br/>quests, streaks")]
    end
    Realm[("Gno.land: arcade realm<br/>on-chain Ranks, pilot cards,<br/>streaks, badges")]

    Game -- "1. sign a free message" --> Adena
    Game -- "2. sign in, start run, finish run" --> Api
    Api <-->|"saves and reads"| Redis
    Api -- "3. points, rank, signed ticket" --> Game
    Game -- "4. Auto-save on-chain" --> Adena
    Adena -- "5. SubmitRun(ticket)" --> Realm
```

**The game (your browser).** All the flying happens on the player's device, with no server needed to feel smooth.

**The referee (a Vercel Function, `api/index.mjs`).** A browser can be tampered with, so the server never just believes
a score. When a run starts it hands out a signed ticket with the start time; when it ends it checks the distance is
possible in that time, works out the points (1 per metre, +50 per near miss), and updates the Ranks, quests and streak.
For a validated run it also returns a ticket signed with its **referee** key for the chain.

**The notes drawer (Upstash Redis).** Pilots (by wallet address), names, best scores, quests, badges and streaks.
Writes use a compare-and-swap so two requests can't overwrite each other.

**The realm (Gno.land).** Stores the runs players choose to save, verifies each ticket itself, and shows the public
Ranks and pilot cards in gnoweb.

### Where things live in the code
| What | Where |
|---|---|
| The game, menus and quests (browser) | `public/js/` (`game.js`, `ui.js`, `quests.js`, `art.js`) |
| Adena in the browser (connect, sign in, Save on-chain) | `public/js/wallet.js` |
| The API (the referee) | `server/core.mjs`, run by `api/index.mjs` on Vercel |
| Adena signature check | `server/adena.mjs` |
| Run tickets for the chain | `server/ticket.mjs` |
| Storage (Redis, or memory for tests) | `server/store.mjs` |
| The Gno realm | `realm/` |
| Tests | `test/`, `realm/*_test.gno`, `realm/filetests/` |

## Adena sign-in
No passwords and no Google: the wallet is the account.
1. The game connects Adena (`AddEstablish`, `GetAccount`) and asks the server for a challenge for that address
   (`GET /api/auth/challenge`).
2. Adena signs the challenge with `SignArbitrary`. Nothing is broadcast and it costs nothing.
3. `POST /api/auth/adena` checks it in `server/adena.mjs`, with Node's own crypto: the public key must hash to the
   address, the signed document must be exactly the challenge on `GNO_CHAIN_ID`, and the secp256k1 signature must be
   valid (low-S). Challenges are signed by the server, expire after 5 minutes and work once.
   `test/adena.test.mjs` checks it against a proof made with Adena's own SDK.

## Live on the Gno.land testnet
- Realm: `gno.land/r/g1yxs2c8n6hduxna60qll6774clduk3pvfwn660s/arcade` on `onyx-1`
  (deploy tx `tv9mx/ehAFhe24GYmRQyJGGL6JykkiBxw0TXSzd+vqE=`, block 1675529)
- Admin: `g1exp9dk6dlmsjchf2ppyet6h8w2derp6p45292d` (the owner's Adena wallet)
- Game: https://skimlark-ultravioletadewale-1537s-projects.vercel.app

## On-chain Ranks (the Gno realm)
`realm/` is the `arcade` realm. After a validated run the server returns a ticket signed with its ed25519
**referee** key; right after the run the game asks Adena to send it from the player's own wallet (`DoContract`: `SubmitRun`, plus `SetName`
the first time). The realm:

| Checks | Stops |
|---|---|
| ed25519 signature matches the referee key | forged or edited scores |
| player in the ticket == the calling wallet | stealing someone else's run |
| chain ID in the ticket == this chain | replaying testnet runs on mainnet |
| run ID never seen before | submitting a run twice |
| near misses ≤ metres / 5 + 3, metres ≤ 10,000,000 | impossible numbers |

It recomputes the points itself and keeps best runs, totals, UTC-day streaks and badges (Bronze 1,000, Silver 3,000,
Gold 8,000, Platinum 20,000). `Render("")` shows the top 50 in gnoweb and `Render("pilot/<address>")` a pilot card.
Other realms can read `BestOf`, `RankOf`, `StreakOf`, `RunsOf`, `MetersOf`. The admin can rotate the referee key
(`SetReferee`), pause submissions (`SetPaused`) and hand over the role (`TransferAdmin`).

Ticket format: `skimlark:v1:<chainID>:<player>:<runID>:<meters>:<nearMisses>:<pilot>`, signed by `server/ticket.mjs`.

### Deploy the realm
1. `gnokey add skimlark`, then get test GNOT at https://faucet.gno.land.
2. Put your address in `realm/gnomod.toml` (`module = "gno.land/r/<your-g1-address>/arcade"`) and in
   `InitialAdmin` in `realm/arcade.gno`.
3. Deploy (chain IDs and RPC endpoints: https://docs.gno.land/resources/gnoland-networks):
   ```sh
   cd realm
   gnokey maketx addpkg -pkgpath "gno.land/r/<your-g1-address>/arcade" -pkgdir . \
     -gas-fee 5000000ugnot -gas-wanted 20000000 -chainid <chain-id> -remote https://rpc.latest.testnets.gno.land:443 skimlark
   ```
4. The referee key: `InitialReferee` in `realm/arcade.gno` is the public half of the `REFEREE_SEED` set on Vercel, so
   the realm accepts runs from the moment it is deployed, with no extra call. If you change the seed, print its public
   key with `node -e "import('./server/ticket.mjs').then(m=>console.log(m.refereeFromSeed(process.argv[1]).publicHex))" <seed>`
   and either update `InitialReferee` before deploying or call `SetReferee` as the admin afterwards.
5. Set `GNO_CHAIN_ID`, `GNO_REALM`, `GNO_RPC`, `GNO_WEB` and `REFEREE_SEED` on Vercel and redeploy.

**Trust model.** A browser can be tampered with, so the server is still the referee that decides a run was possible.
The realm adds what a server alone can't: scores nobody can edit later, replay or steal, visible to everyone, that
outlive the server. If the referee key leaks, the admin pauses submissions and rotates it.


### Season quests and badges on-chain
Tickets are `skimlark:v2` and also carry the run's zone, lives used, day, quest streak, the last 7 played days and
the quests finished in them. The realm stores each quest once per pilot and keeps 26 badges with Bronze to Platinum
tiers: quest families, skill feats (Graze, Ghost, Hairsbreadth), zone explorer and looper, monthly and full-season
milestones (Dec 2026 to Jun 2027), Chain runs and Top Gun (best rank). Query them with `BadgesOf(addr)` and
`QuestsDoneOf(addr)`, or open the pilot card. Badge thresholds come from `public/js/quests.js`;
`node scripts/gen-badges.mjs` regenerates `realm/badges_gen.gno` (a test fails if they drift).

### In-game Ranks read from the chain
With `GNO_RPC` set, the Ranks screen calls the realm's `Top(n)` directly over the chain's RPC (a free, read-only
query, no wallet needed) and shows "ON GNO.LAND". If the chain can't be reached it falls back to the server's board.

## Do I need a database?
Yes, a small one: Upstash Redis keeps sign-in challenges, run sessions (to validate a run before signing it) and the
off-chain board for players who don't save. Everything that counts as proof (scores, quests, badges, ranks) is in the realm.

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
   - `GNO_CHAIN_ID`, `GNO_REALM`, `GNO_RPC`, `GNO_WEB`, `REFEREE_SEED` (secret): see "Deploy the realm"
4. Deploy. Without the Gno settings the game still works, without the Save on-chain button.
