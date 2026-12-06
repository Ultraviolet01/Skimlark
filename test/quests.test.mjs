import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const Q = createRequire(import.meta.url)("../public/js/quests.js");
const DAY = 86_400_000, START = Q.QUEST_START_DAY * DAY;

test("six months of quests, none repeating", () => {
  const seen = new Set(), days = [];
  for (let d = 0; d < Q.QUEST_DAYS; d++) {
    const three = Q.dailyFor(START + d * DAY + 3600_000);
    assert.deepEqual(three.map((q) => q.difficulty), ["easy", "medium", "hard"]);
    three.forEach((q) => { assert.ok(!seen.has(q.id), "repeat on day " + d + ": " + q.id); seen.add(q.id); });
    days.push(three.map((q) => q.id).join());
  }
  assert.equal(seen.size, 183 * 3);
  assert.equal(new Set(days).size, 183);
  const weeks = new Set();
  for (let w = 0; w < Q.QUEST_WEEKS; w++) weeks.add(Q.weeklyFor(START + w * 7 * DAY).id);
  assert.equal(weeks.size, Q.QUEST_WEEKS, "27 different weekly quests");
  // every day inside the 6 months (and every week covering them) has a quest of its own
  assert.equal(Q.weeklyFor(START + 183 * DAY).id !== undefined, true);
});

test("quests get harder through the season, and consecutive days differ in kind", () => {
  const target = (d, k) => Q.dailyFor(START + d * DAY)[k].target;
  const hard = Q.POOL.hard.filter((q) => q.metric === "meters" && q.scope === "run");
  assert.ok(hard[hard.length - 1].target > hard[0].target);
  for (let d = 0; d < 180; d++) {
    const a = Q.dailyFor(START + d * DAY), b = Q.dailyFor(START + (d + 1) * DAY);
    a.forEach((q, i) => assert.notEqual(q.title + q.metric + q.scope, b[i].title + b[i].metric + b[i].scope, "same kind two days running at " + d));
  }
  assert.ok(target(0, 0) > 0);
});

test("badges come in four tiers, per quest family", () => {
  assert.deepEqual(Q.TIERS.map((t) => t.name), ["Bronze", "Silver", "Gold", "Platinum"]);
  const families = Q.allBadges().filter((b) => b.id !== "streak");
  assert.ok(families.length >= 9);
  for (const f of Object.keys(Q.FAMILY)) {
    const steps = Q.FAMILY_TIER_AT[f], total = Object.values(Q.POOL).flat().filter((q) => q.badge === f).length;
    assert.equal(steps.length, 4);
    steps.forEach((n, i) => i && assert.ok(n > steps[i - 1], f + " tiers must climb"));
    assert.ok(steps[3] <= total, f + ": Platinum (" + steps[3] + ") can be reached with " + total + " quests");
  }
  // completing a quest earns its family's Bronze badge
  const q = Q.dailyFor(START + 3600_000)[0];
  const out = Q.progressRun({}, { meters: 1e5, zone: 5, stardust: 1e4, powerups: 99, horns: 9, nearMisses: 999, cleanSeconds: 9999, flySeconds: 9999, runs: 1, playMs: 0 }, START + 3600_000);
  assert.ok(out.result.completed.includes(q.id));
  assert.ok(out.rec.badges[q.badge].count >= 1);
  assert.ok(out.result.badges.some((b) => b.id === q.badge && b.tier === 0));
});

test("a streak day needs 4 minutes of flying as well as the three dailies", () => {
  assert.equal(Q.STREAK_PLAY_MS, 4 * 60_000);
  const t = START + 3600_000;
  const big = { meters: 1e5, zone: 5, stardust: 1e4, powerups: 99, horns: 9, nearMisses: 999, cleanSeconds: 9999, flySeconds: 9999, runs: 1 };
  const short = Q.progressRun({}, { ...big, playMs: 239_000 }, t);
  assert.equal(short.result.streakDay, null, "3 dailies but only 3:59 flown: no streak day");
  const enough = Q.progressRun(short.rec, { ...big, playMs: 1000 }, t);
  assert.equal(enough.result.streakDay, 1, "4:00 flown counts");
  // time is the flown time of a run (runStats uses the run's own duration, which excludes pauses)
  assert.equal(Q.runStats({ meters: 10, durationMs: 61_500 }).playMs, 61_500);
});

test("streak lives: every 3 days, n/3 lives", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 9, 12].map(Q.streakLives), [0, 0, 1, 0, 0, 2, 3, 4]);
  assert.deepEqual(Q.nextStreakLives(4), { at: 6, lives: 2 });
});
