import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import { generate } from "../scripts/gen-badges.mjs";
const Q = createRequire(import.meta.url)("../public/js/quests.js");

test("the realm's badge table matches quests.js (run node scripts/gen-badges.mjs if this fails)", () => {
  assert.equal(fs.readFileSync(new URL("../realm/badges_gen.gno", import.meta.url), "utf8"), generate());
});

test("new badges: feats, zones, months, season and chain", () => {
  const ids = Q.allBadges().map((b) => b.id);
  for (const id of ["graze", "ghost", "hairs", "explorer", "looper", "season", "chain", "topgun", "m202612", "m202706"]) assert.ok(ids.includes(id), id);
  assert.equal(ids.length, 26);
  for (const b of Q.allBadges()) assert.ok(Q.GLYPH_PATHS[b.glyph], "glyph for " + b.id);
  assert.equal(Q.MONTHS.reduce((n, m) => n + m.days, 0), Q.QUEST_DAYS);
  assert.deepEqual(Q.runFeats({ meters: 3000, nearMisses: 30, livesUsed: 0, zone: 2 }), { graze: 30, ghost: 3000, hairs: 10, explorer: 2, looper: 0 });
  assert.deepEqual(Q.runFeats({ meters: 500, nearMisses: 9, livesUsed: 2, zone: 7 }), { graze: 9, ghost: 0, hairs: 0, explorer: 5, looper: 7 });
  assert.equal(Q.tierIndex("topgun", { best: 1 }), 3);
  assert.equal(Q.tierIndex("topgun", { best: 0 }), -1);
  assert.equal(Q.monthBadge(Q.QUEST_START_DAY), "m202612");
  assert.equal(Q.monthBadge(Q.QUEST_START_DAY - 1), null);
});

test("a run records feats, the month, the season, and keeps a week of quests for the chain", () => {
  const DAY = 86400000, t0 = Q.QUEST_START_DAY * DAY + 3600000;
  let rec = {};
  const run = (t, extra) => { const o = Q.progressRun(rec, Q.runStats({ meters: 1200, durationMs: 40000, nearMisses: 14, ...extra }), t); rec = o.rec; return o; };
  const first = run(t0);
  assert.ok(first.result.completed.length >= 1);
  assert.equal(rec.badges.graze.best, 14);
  assert.equal(rec.badges.ghost.best, 1200);
  assert.equal(rec.badges.m202612.count, 1);
  assert.equal(rec.badges.season.count, 1);
  assert.deepEqual(rec.days, [Q.QUEST_START_DAY]);
  assert.ok(rec.recent.length >= 1 && rec.recent.every((e) => e.q && e.f && e.d === Q.QUEST_START_DAY));
  run(t0 + 1000);                       // same day: the month counts the day once
  assert.equal(rec.badges.m202612.count, 1);
  run(t0 + 26 * DAY, { livesUsed: 1 }); // 2 January: a new month, and the week of quests has moved on
  assert.equal(rec.badges.m202701.count, 1);
  assert.equal(rec.badges.season.count, 2);
  assert.ok(rec.recent.every((e) => e.d > Q.QUEST_START_DAY + 26 - 7));
  assert.deepEqual(rec.days, [Q.QUEST_START_DAY + 26]);
});
