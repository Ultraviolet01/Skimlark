// Browser test: node test/e2e.mjs   (CHROME=<chromium path>, SHOTS=<dir>; needs playwright-core)
// Adena is replaced by a stand-in wallet with a real key (it signs exactly like Adena), so this runs offline.
import { createRequire } from "node:module";
import fs from "node:fs";
import { startDev } from "../server/dev.mjs";
import { testWallet } from "./wallet.mjs";
const { chromium } = createRequire(import.meta.url)("playwright-core");

const OUT = process.env.SHOTS || "/tmp/hd-shots"; fs.mkdirSync(OUT, { recursive: true });
let failed = 0;
const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) failed++; };
const server = await startDev({ port: 3199, env: { GNO_CHAIN_ID: "dev", GNO_REALM: "gno.land/r/g1test/arcade", GNO_WEB: "https://gno.land", REFEREE_SEED: "11".repeat(32) } });

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
page.on("console", (m) => { if (m.type() === "error" && !/fonts\.g|Failed to load resource|ERR_/.test(m.text())) errors.push("console: " + m.text()); });
await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
// The stand-in Adena: same method names and response shapes; signing happens in Node with a real secp256k1 key
const wallet = testWallet("e2e-" + Date.now());
const contracts = [];
await page.exposeFunction("__adenaSign", (data) => wallet.signArbitrary(data));
await page.exposeFunction("__adenaContract", (tx) => { contracts.push(tx); return "HASH" + contracts.length; });
await page.addInitScript((address) => {
  const okr = (data, type = "SUCCESS") => ({ status: "success", type, data });
  window.adena = {
    AddEstablish: async () => okr(null, "CONNECTION_SUCCESS"),
    GetAccount: async () => okr({ address, chainId: "dev" }),
    GetNetwork: async () => okr({ chainId: "dev" }),
    SignArbitrary: async ({ signer, data }) => (signer === address ? okr(await window.__adenaSign(data)) : { status: "failure", type: "ACCOUNT_MISMATCH" }),
    DoContract: async (tx) => okr({ hash: await window.__adenaContract(tx) }, "TRANSACTION_SUCCESS"),
  };
}, wallet.address);
const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` });
const flying = () => page.evaluate(() => SkimUI._game().state);

await page.goto("http://localhost:3199/#test", { waitUntil: "load" });
await page.waitForSelector("#pilotPick .pilot-card", { timeout: 20000 });
await page.waitForTimeout(1500); await shot("01-home");
ok((await page.locator(".pilot-card").count()) === 3, "home shows 3 pilots");
ok(!(await page.locator("text=/NFT|practice|laser/i").count()), "no NFT / practice / laser wording on home");
ok(/CONNECT & PLAY/.test(await page.locator("#playBtn").innerText()), "PLAY asks for a wallet first: " + await page.locator("#playBtn").innerText());
for (const id of ["blaster", "ace", "rookie"]) { await page.click(`.pilot-card[data-pilot="${id}"]`); ok((await page.locator(`.pilot-card[data-pilot="${id}"].on`).count()) === 1, "can pick " + id); }
await page.click('.pilot-card[data-pilot="ace"]');

// Connect Adena (signs a free message), then the pilot name
ok(/^Connect$/.test(await page.locator("#pilotChipText").innerText()), "home button says Connect"); await shot("02-connect");
await page.click("#pilotChip");
await page.waitForFunction(() => /^Pilot_/.test(document.getElementById("pilotChipText").textContent), null, { timeout: 8000 });
ok(await page.locator("#menuPanel.show").count() === 1 && !(await page.locator("#pilotPanel.show").count()), "Connect opens Adena straight from home, no extra page");
ok(true, "connected with Adena and got a pilot name: " + await page.locator("#pilotChipText").innerText());
// Tapping the name opens the pilot panel to change it
await page.click("#pilotChip"); await page.waitForSelector("#nameBlock", { state: "visible" });
ok((await page.locator("#walletAddr").innerText()) === wallet.address, "the panel shows the connected wallet address");
await page.fill("#pilotInput", "Smoke_" + Math.floor(Math.random() * 1e6));
await page.click("#pilotSave");
await page.waitForFunction(() => /Saved/.test(document.getElementById("pilotStatus").textContent), null, { timeout: 8000 });
await page.waitForSelector("#menuPanel.show", { timeout: 4000 });

// Fly
await page.click("#playBtn"); await page.waitForTimeout(1200); await shot("03-ready");
ok(/ACE/.test(await page.locator("#msg").innerText()), "ready screen names the pilot");
ok(/counts for the Ranks/i.test(await page.locator("#msg").innerText()), "run is registered for the Ranks");
// Watch what the game claims and what the server's replay says
let finishSent = null, finishGot = null;
page.on("request", (r) => { if (r.url().endsWith("/api/run/finish")) finishSent = JSON.parse(r.postData() || "{}"); });
page.on("response", async (r) => { if (r.url().endsWith("/api/run/finish")) finishGot = await r.json().catch(() => null); });
await page.keyboard.press("Space"); await page.waitForTimeout(1500); await shot("04-flying");
ok((await flying()) === "playing", "game is playing");
const t0 = Date.now();
while (Date.now() - t0 < 70000 && (await flying()) === "playing") { await page.mouse.move(640 + Math.sin(Date.now() / 300) * 300, 360 + Math.cos(Date.now() / 250) * 200); await page.waitForTimeout(200); }
await page.waitForSelector("#hsScreen.show, #gameOver.show", { timeout: 15000 });
if (await page.locator("#hsScreen.show").count()) { await page.waitForSelector("#hsScreen.ready", { timeout: 8000 }); await shot("05-newbest"); await page.keyboard.press("Space"); }
await page.waitForSelector("#gameOver.show", { timeout: 8000 }); await page.waitForTimeout(2000); await shot("06-gameover");
await page.waitForFunction(() => /Ranks/.test(document.getElementById("goRank").textContent), null, { timeout: 8000 }).catch(() => {});
const rank = (await page.locator("#goRank").innerText()).replace(/\n/g, " ");
ok(/rank 1/.test(rank), "run reached the online Ranks: " + rank);
ok(finishSent && typeof finishSent.inputs === "string" && finishSent.inputs.length > 0, "the run sends its recorded steering (" + (finishSent ? finishSent.inputs.length : 0) + " chars)");
ok(finishGot && finishGot.status === "validated" && finishGot.meters === finishSent.meters && finishGot.meters > 0,
  "the server's replay of the run matches the game exactly: " + (finishGot && finishGot.meters) + " m replayed, " + (finishSent && finishSent.meters) + " m flown");
// Save on-chain: one tap sends SetName + SubmitRun with the server's ticket from the player's wallet
await page.waitForSelector("#chainBtn", { state: "visible", timeout: 8000 }); await shot("06b-save-onchain");
await page.waitForFunction(() => /Saved on-chain/.test(document.getElementById("chainBtnLabel").textContent), null, { timeout: 8000 });
const tx = contracts[0], msgs = (tx && tx.messages) || [];
const submit = msgs.find((m) => m.value.func === "SubmitRun"), named = msgs.find((m) => m.value.func === "SetName");
ok(!!submit && submit.type === "/vm.m_call" && submit.value.pkg_path === "gno.land/r/g1test/arcade" && submit.value.caller === wallet.address,
  "the run saves on-chain by itself: SubmitRun on the arcade realm from the player's wallet");
ok(!!submit && new RegExp("^skimlark:v2:dev:" + wallet.address + ":[0-9a-f]{32}:\\d+:\\d+:ace:\\d+:\\d+:\\d+:\\d+:[0-9,-]+:[a-z0-9.,-]+$").test(submit.value.args[0]) && /^[0-9a-f]{128}$/.test(submit.value.args[1]),
  "the ticket names this wallet, the run and the pilot, with a referee signature: " + (submit && submit.value.args[0]));
ok(!!named && /^Smoke_/.test(named.value.args[0]), "the first save also puts the pilot name on-chain");
ok(/pilot card/.test(await page.locator("#endHint").innerText()), "links to the pilot's on-chain card"); await shot("06c-saved-onchain");
await page.click("#endLbBtn"); await page.waitForSelector("#lbPanel.show"); await page.waitForTimeout(1200); await shot("07-ranks");
ok(/Smoke_/.test(await page.locator("#lbList").innerText() + await page.locator("#lbPodium").innerText()), "ranks lists the pilot");
await page.click("#lbBack");

// Signing out (Disconnect) and back to a fresh page
await page.click("#pilotChip"); await page.waitForSelector("#signOut", { state: "visible" });
await page.click("#signOut");
ok(/^Connect$/.test(await page.locator("#pilotChipText").innerText()) && await page.locator("#menuPanel.show").count() === 1, "Disconnect signs the wallet out and returns home");
ok((await page.locator(".pilot-card").count()) === 3, "home still shows the 3 pilots");
ok(!(await page.locator("#workshopBtn, #bankBtn, #workshopPanel").count()), "no Workshop left in the page");
await page.goto("http://localhost:3199/?r=2", { waitUntil: "load" }); await page.waitForSelector("#pilotPick .pilot-card"); await page.waitForTimeout(1500);

// Quests, streak, zones, pickups and lives are the original game's: check they are all still there
await page.click("#questBtn").catch(() => {}); await page.waitForSelector("#questPanel.show"); await page.waitForTimeout(600); await shot("10-quests");
const qtext = await page.locator("#questPanel").innerText();
ok(/streak/i.test(qtext) && /DAILY/i.test(qtext) && /WEEKLY/i.test(qtext), "quests screen has dailies, weekly and the streak");
await page.click("#questBack"); await page.click("#howBtn");
for (let i = 0; i < 7; i++) { await page.waitForTimeout(400); await shot("11-how-" + (i + 1)); if (i < 6) await page.click("#howNext"); }
ok(/ON GNO\.LAND/i.test(await page.locator("#howPanel").innerText()) && /Save on-chain/.test(await page.locator("#howPanel").innerText()), "How to play explains Adena and saving on-chain");
ok(!(await page.locator("#howPanel").innerText()).match(/NFT|laser|Monad/i), "How to play has no NFT / laser wording");
ok(errors.length === 0, "no page or console errors" + (errors.length ? ": " + errors.join(" | ") : ""));
await browser.close(); server.close();
console.log(failed ? failed + " check(s) failed" : "all checks passed"); process.exit(failed ? 1 : 0);
