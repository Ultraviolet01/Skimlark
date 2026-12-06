/*
 * Quests: 3 daily quests (easy, medium, hard) and 1 weekly quest, the same for
 * every player, chosen from the date. Completing a quest earns its badge; finishing all three dailies on
 * consecutive days builds a streak, which earns streak badges. Rewards are badges only.
 *
 * Run in the browser (js/demo.js keeps the progress on the device).
 * Days and weeks change at 00:00 UTC; weeks start on Monday.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./traits.js"));
  else root.SkimQuests = factory(root.SkimTraits);
})(typeof self !== "undefined" ? self : this, function (Traits) {
  // metric: what a run contributes. scope "run": one run must reach the target; "day"/"week": runs add up.
  // Run stats used: meters, zone (1 = Outer Space, 2 = Asteroid Belt, ...), stardust, powerups, horns,
  // nearMisses, cleanSeconds (seconds flown if no life was used, else 0), flySeconds (seconds flown), runs (always 1).
  // Targets are tuned to the speed curve: about 1,000 m at 30 s, 3,000 m at 65 s, 5,000 m at 95 s, and
  // the Asteroid Belt at 2 minutes (6,754 m), Galactic Drift at 6 minutes (25,670 m).
  //
  // SIX MONTHS WITHOUT A REPEAT. Every quest is generated from a ladder (a template with a start, a step and a count), so each
  // target is used once: 183 days x 3 dailies (easy, medium, hard) and 27 weeklies. Day 1 is QUEST_START_DAY; the ladders climb as
  // the months go by. Only after day 183 does the cycle begin again. Every quest belongs to a badge family (see FAMILY below).
  const QUEST_START_DAY = 20794;   // 2026-12-07 (UTC), the first day of the season
  const QUEST_DAYS = 183, QUEST_WEEKS = 27;
  const n0 = n => Number(n).toLocaleString("en-US");
  const dur = s => (s < 60 ? s + " seconds" : Math.floor(s / 60) + " min" + (s % 60 ? " " + (s % 60) + " s" : ""));
  const minutes = s => { const m = s / 60; return (Number.isInteger(m) ? m : m.toFixed(1)) + " minutes"; };
  // [key, badge family, metric, scope, title, description(target), first target, step, how many]
  const T = (key, fam, metric, scope, title, desc, start, step, count) => ({ key, fam, metric, scope, title, desc, start, step, count });
  const TEMPLATES = {
    easy: [
      T("fly", "flyer", "meters", "run", "Warm-up flight", n => `Fly ${n0(n)} m in one run`, 800, 100, 30),
      T("dust", "dust", "stardust", "day", "Dust collector", n => `Collect ${n0(n)} Stardust today`, 30, 5, 30),
      T("pdust", "dust", "stardust", "run", "Pocket dust", n => `Collect ${n0(n)} Stardust in one run`, 20, 3, 20),
      T("power", "power", "powerups", "day", "Power hungry", n => `Grab ${n} power-up${n > 1 ? "s" : ""} today`, 1, 1, 8),
      T("runs", "runs", "runs", "day", "Frequent flyer", n => `Finish ${n} runs today`, 2, 1, 8),
      T("near", "swoosh", "nearMisses", "run", "Brush past", n => `Get ${n} near misses in one run`, 2, 1, 14),
      T("time", "clock", "flySeconds", "day", "Flight time", n => `Fly ${minutes(n)} in total today`, 120, 15, 24),
      T("total", "mileage", "meters", "day", "Short hops", n => `Fly ${n0(n)} m in total today`, 2000, 250, 24),
      T("clean", "steady", "cleanSeconds", "run", "Clean start", n => `Fly ${dur(n)} in one run without using a life`, 20, 3, 16),
      T("dnear", "swoosh", "nearMisses", "day", "Close calls", n => `Get ${n} near misses today`, 5, 2, 16),
    ],
    medium: [
      T("fly", "flyer", "meters", "run", "Long haul", n => `Fly ${n0(n)} m in one run`, 2000, 150, 30),
      T("near", "swoosh", "nearMisses", "run", "Close shaves", n => `Get ${n} near misses in one run`, 6, 1, 20),
      T("horn", "horn", "horns", "day", "Golden find", n => `Collect ${n === 1 ? "a Golden Horn" : n + " Golden Horns"} today`, 1, 1, 3),
      T("total", "mileage", "meters", "day", "Mileage", n => `Fly ${n0(n)} m in total today`, 6000, 500, 30),
      T("clean", "steady", "cleanSeconds", "run", "Steady hands", n => `Fly ${dur(n)} in one run without using a life`, 45, 5, 24),
      T("power", "power", "powerups", "day", "Power surge", n => `Grab ${n} power-ups today`, 3, 1, 12),
      T("pdust", "dust", "stardust", "run", "Dust trail", n => `Collect ${n0(n)} Stardust in one run`, 60, 5, 24),
      T("time", "clock", "flySeconds", "day", "Long shift", n => `Fly ${minutes(n)} in total today`, 360, 30, 24),
      T("dust", "dust", "stardust", "day", "Dust hoarder", n => `Collect ${n0(n)} Stardust today`, 100, 10, 24),
      T("dnear", "swoosh", "nearMisses", "day", "Daredevil", n => `Get ${n} near misses today`, 12, 2, 20),
      T("prun", "power", "powerups", "run", "Charged up", n => `Grab ${n} power-ups in one run`, 2, 1, 4),
      T("runs", "runs", "runs", "day", "Regular", n => `Finish ${n} runs today`, 6, 1, 8),
    ],
    hard: [
      T("fly", "flyer", "meters", "run", "Deep space", n => `Fly ${n0(n)} m in one run`, 4500, 200, 40),
      T("total", "mileage", "meters", "day", "Endurance", n => `Fly ${n0(n)} m in total today`, 12000, 700, 30),
      T("near", "swoosh", "nearMisses", "run", "Thrill seeker", n => `Get ${n} near misses in one run`, 12, 1, 25),
      T("clean", "steady", "cleanSeconds", "run", "Untouchable", n => `Fly ${dur(n)} in one run without using a life`, 90, 5, 24),
      T("pdust", "dust", "stardust", "run", "Stardust storm", n => `Collect ${n0(n)} Stardust in one run`, 100, 8, 20),
      T("prun", "power", "powerups", "run", "Fully charged", n => `Grab ${n} power-ups in one run`, 3, 1, 6),
      T("horn", "horn", "horns", "day", "Twin horns", n => `Collect ${n} Golden Horns today`, 2, 1, 3),
      T("time", "clock", "flySeconds", "day", "Marathon session", n => `Fly ${minutes(n)} in total today`, 600, 30, 20),
      T("dnear", "swoosh", "nearMisses", "day", "Nerves of steel", n => `Get ${n} near misses today`, 30, 3, 24),
      T("dust", "dust", "stardust", "day", "Stardust vault", n => `Collect ${n0(n)} Stardust today`, 250, 20, 20),
      T("zone", "flyer", "zone", "run", "Belt runner", () => "Reach the Asteroid Belt", 2, 1, 1),
      T("runs", "runs", "runs", "day", "Tireless", n => `Finish ${n} runs today`, 10, 1, 5),
    ],
    weekly: [
      T("total", "mileage", "meters", "week", "Marathon pilot", n => `Fly ${n0(n)} m in total this week`, 40000, 5000, 6),
      T("dust", "dust", "stardust", "week", "Star hoarder", n => `Collect ${n0(n)} Stardust this week`, 800, 100, 6),
      T("time", "clock", "flySeconds", "week", "Frequent pilot", n => `Fly ${Math.round(n / 60)} minutes in total this week`, 3000, 600, 6),
      T("horn", "horn", "horns", "week", "Horn hunter", n => `Collect ${n} Golden Horns this week`, 4, 1, 4),
      T("dailies", "dedicated", "dailies", "week", "Dedicated", n => `Complete ${n} daily quests this week`, 9, 2, 5),
      T("near", "swoosh", "nearMisses", "week", "Needle threader", n => `Get ${n} near misses this week`, 60, 10, 6),
      T("runs", "runs", "runs", "week", "Always flying", n => `Finish ${n} runs this week`, 25, 5, 4),
      T("zone", "flyer", "zone", "run", "Drifter", () => "Reach Galactic Drift", 3, 1, 1),
    ],
  };
  // Takes one rung from every ladder in turn (the starting ladder rotates), so neighbours differ and difficulty climbs with time
  function buildPool(list, count, diff) {
    const out = [];
    for (let k = 0; out.length < count; k++) {
      let any = false;
      for (let i = 0; i < list.length && out.length < count; i++) {
        const t = list[(i + k * 3) % list.length];
        if (k >= t.count) continue;
        any = true;
        const target = t.start + t.step * k;
        out.push({ id: diff[0] + "-" + t.key + "-" + target, title: t.title, desc: t.desc(target), metric: t.metric, scope: t.scope, target, badge: t.fam,
          difficulty: diff, kind: diff === "weekly" ? "weekly" : "daily" });
      }
      if (!any) throw new Error("Not enough quest ladders for " + diff);
    }
    return out;
  }
  const POOL = { easy: buildPool(TEMPLATES.easy, QUEST_DAYS, "easy"), medium: buildPool(TEMPLATES.medium, QUEST_DAYS, "medium"),
    hard: buildPool(TEMPLATES.hard, QUEST_DAYS, "hard"), weekly: buildPool(TEMPLATES.weekly, QUEST_WEEKS, "weekly") };
  const STREAKS = [3, 7, 14, 30];   // Streak badge tiers: days in a row
  // A day counts toward the streak when all 3 dailies are done AND validated runs that day add up to 4 minutes (time flown in a run: paused time and menus don't count)
  const STREAK_PLAY_MS = 4 * 60000;
  // Streak lives: every 3rd day in a row banks lives: 3 days -> 1, 6 -> 2, 9 -> 3, 12 -> 4 ... A broken streak
  // starts counting again from day 1, so the rewards can be earned again.
  const STREAK_BLOCK = 3;
  const streakLives = n => (n >= STREAK_BLOCK && n % STREAK_BLOCK === 0 ? n / STREAK_BLOCK : 0);
  const nextStreakLives = n => { const at = (Math.floor(n / STREAK_BLOCK) + 1) * STREAK_BLOCK; return { at, lives: streakLives(at) }; };

  // ---------- Badges ----------
  // One badge per quest family (distance, dust, near misses ...), plus one Streak badge. Every completed quest counts toward its
  // family's badge. Badges level up through four tiers, like trophies: Bronze, Silver, Gold, Platinum. The Streak badge levels up
  // by the longest streak. The frame's shape and metal say the tier.
  const FAMILY = {
    flyer: { name: "Long Hauler", desc: "Fly far in a single run and reach new zones", glyph: "arrow", color: "#4fa8ff" },
    mileage: { name: "Mileage Master", desc: "Fly far in total over a day or a week", glyph: "arrow", color: "#6ee7a8" },
    dust: { name: "Stardust Collector", desc: "Collect Stardust", glyph: "star", color: "#ffcf4d" },
    power: { name: "Power Pilot", desc: "Grab power-ups", glyph: "bolt", color: "#b27cff" },
    horn: { name: "Horn Hunter", desc: "Find Golden Horns", glyph: "horn", color: "#ffb347" },
    swoosh: { name: "Daredevil", desc: "Scrape past rocks for near misses", glyph: "swoosh", color: "#3fd0c9" },
    steady: { name: "Steady Hands", desc: "Fly without using a life", glyph: "shield", color: "#6ee7a8" },
    clock: { name: "Flight Time", desc: "Spend time in the air", glyph: "clock", color: "#7cc8ff" },
    runs: { name: "Frequent Flyer", desc: "Fly lots of runs", glyph: "rocket", color: "#ff9a3c" },
    dedicated: { name: "Dedicated", desc: "Complete daily quests, week after week", glyph: "calendar", color: "#ff5d73" },
  };
  const COLOR = { streak: "#ff7a3d" };

  // More badges, beyond the quest families. Each has its own tier steps (Bronze, Silver, Gold, Platinum) and a kind:
  //   best   - the best a single run has done (record { best })
  //   month  - days flown in one calendar month of the season (record { count })
  //   season - months of the season flown in (record { count })
  //   chain  - kept only on Gno.land by the arcade realm; the game reads it from the chain
  // `lower`: a smaller number is better (a rank).
  const ZONE_NAMES = ["Outer Space", "Asteroid Belt", "Galactic Drift", "Deep Space", "Milky Way"];
  const EXTRA = {
    graze: { kind: "best", name: "Grazer", desc: "Most near misses in a single run", glyph: "graze", color: "#3fd0c9", steps: [10, 25, 45, 70], unit: "near misses in one run" },
    ghost: { kind: "best", name: "Ghost Run", desc: "Fly far in one run without using a life", glyph: "ghost", color: "#c9d6ff", steps: [1500, 4000, 8000, 15000], unit: "m in one run without a life" },
    hairs: { kind: "best", name: "Hairsbreadth", desc: "Near misses per 1,000 m, in a run of at least 1,000 m", glyph: "needle", color: "#ff7ab6", steps: [10, 15, 20, 30], unit: "near misses per 1,000 m" },
    explorer: { kind: "best", name: "Explorer", desc: "Reach new zones: Asteroid Belt, Galactic Drift, Deep Space, Milky Way", glyph: "planet", color: "#9b8cff", steps: [2, 3, 4, 5], unit: "zone" },
    looper: { kind: "best", name: "Loop the Loop", desc: "Fly past the Milky Way and round the zones again, in one run", glyph: "loop", color: "#ff9a3c", steps: [6, 7, 8, 10], unit: "zones in one run" },
    season: { kind: "season", name: "Full Season", desc: "Fly in every month of the season, December to June", glyph: "trophy", color: "#ffcf4d", steps: [2, 4, 6, 7], unit: "months flown" },
    chain: { kind: "chain", name: "On-chain Pilot", desc: "Save runs on Gno.land", glyph: "link", color: "#5ef0c0", steps: [1, 10, 50, 100], unit: "runs saved on-chain" },
    topgun: { kind: "chain", name: "Top Gun", desc: "Climb the on-chain Ranks", glyph: "crown", color: "#ffd24d", steps: [50, 25, 10, 1], lower: true, unit: "best on-chain rank" },
  };
  // One badge for each month of the season: days flown that month. Steps scale with the days the season has in it.
  const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const monthOfDay = (day) => new Date(day * 86400000).toISOString().slice(0, 7);   // "2026-12"
  const MONTHS = (() => {
    const out = {};
    for (let d = QUEST_START_DAY; d < QUEST_START_DAY + QUEST_DAYS; d++) { const m = monthOfDay(d); out[m] = (out[m] || 0) + 1; }
    return Object.keys(out).map((m) => {
      const n = out[m], s1 = Math.max(2, Math.round(n * 0.2)), s2 = Math.max(s1 + 1, Math.round(n * 0.5)), s3 = Math.max(s2 + 1, Math.round(n * 0.8));
      return { id: "m" + m.replace("-", ""), month: m, days: n, steps: [1, s1, s2, s3] };
    });
  })();
  MONTHS.forEach((m) => {
    const [y, mo] = m.month.split("-").map(Number);
    EXTRA[m.id] = { kind: "month", name: MONTH_NAMES[mo - 1] + " " + y, desc: "Fly on different days in " + MONTH_NAMES[mo - 1] + " " + y + " (" + m.days + " days of the season)",
      glyph: "calendar", color: "#ff5d73", steps: m.steps, unit: "days flown that month", month: m.month };
  });
  const TIERS = [
    { id: "bronze", name: "Bronze", metal: "#d08a4e", shape: "circle" },
    { id: "silver", name: "Silver", metal: "#d6dde9", shape: "shield" },
    { id: "gold", name: "Gold", metal: "#ffcf4d", shape: "hexagon" },
    { id: "platinum", name: "Platinum", metal: "#9fe8ff", shape: "star" },
  ];
  const STREAK_TIER_AT = STREAKS;         // days in a row
  // Completions a family needs for Silver, Gold and Platinum, scaled to how many quests that family has in the season
  const FAMILY_TIER_AT = {};
  Object.keys(FAMILY).forEach(f => {
    const total = [].concat(POOL.easy, POOL.medium, POOL.hard, POOL.weekly).filter(q => q.badge === f).length;
    const silver = Math.max(2, Math.round(total * 0.12)), gold = Math.max(silver + 1, Math.round(total * 0.3)), plat = Math.max(gold + 1, Math.round(total * 0.55));
    FAMILY_TIER_AT[f] = [1, silver, gold, plat];
  });

  // Drawing data, shared by the page (SVG) and the run card (canvas Path2D).
  // Glyphs use a 24 x 24 box; frames a 48 x 48 box.
  const GLYPH_PATHS = {
    arrow: "M12 20V5M6 11l6-6 6 6",
    planet: "M12 7a5 5 0 1 1 0 10a5 5 0 1 1 0-10M3 15c3 2 15-3 18-8",
    star: "M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6-4.5-4.2 6.1-.7z",
    bolt: "M13 3L5 14h6l-1 7 8-11h-6z",
    horn: "M5 20c7-1 12-7 13-16M5 20l3-3M18 4c1 4-1 9-5 12",
    rocket: "M12 3c3 2.5 4.5 6 4.5 10l-2 3h-5l-2-3c0-4 1.5-7.5 4.5-10zM12 9.5a1.5 1.5 0 1 1 0 .01M10 19l2 2.5 2-2.5",
    swoosh: "M3 16c6 0 10-4 18-10M3 20c7 0 11-3 18-8",
    shield: "M12 3l7 3v5c0 5-3 8.5-7 10-4-1.5-7-5-7-10V6zM9 12l2 2 4-4",
    calendar: "M4 6h16v14H4zM4 10h16M8 3v5M16 3v5M8 14h3",
    clock: "M12 3a9 9 0 1 1 0 18a9 9 0 1 1 0-18M12 7v5l3.5 2",
    flame: "M12 3c.5 4 5 6 5 11a5 5 0 0 1-10 0c0-3 2-4.5 2-6.5 1.2 1 2 2.2 2 3.5 1.5-2.5 1-5.5 1-8z",
    graze: "M4 18c5-1 9-5 11-11M9 19c4-1 8-4 10-9M17 4a2 2 0 1 1 0 .01",
    ghost: "M6 20V11a6 6 0 0 1 12 0v9l-2-2-2 2-2-2-2 2-2-2zM9.5 11h.01M14.5 11h.01",
    needle: "M4 20L18 6M15 4l5 5M6 14l4 4",
    loop: "M12 5a7 7 0 1 1-6.3 4M5 4v5h5",
    trophy: "M7 4h10v4a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M12 13v4M8 20h8M9 17h6",
    link: "M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1",
    crown: "M4 18h16M5 16L4 7l5 4 3-6 3 6 5-4-1 9z",
  };
  const star = (() => {   // 8-point star
    const pts = [];
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2 - Math.PI / 2, r = k % 2 ? 17.5 : 23;
      pts.push((24 + Math.cos(a) * r).toFixed(1) + " " + (24 + Math.sin(a) * r).toFixed(1));
    }
    return "M" + pts.join("L") + "z";
  })();
  const SHAPE_PATHS = {
    circle: "M24 3a21 21 0 1 1 0 42a21 21 0 1 1 0-42z",
    shield: "M24 2.5l19 6.5v13c0 11.5-8.5 19.5-19 24C13.5 41.5 5 33.5 5 22V9z",
    hexagon: "M24 1.5l20 11.5v22L24 46.5 4 35V13z",
    star,
  };

  const ALL = {};
  ["easy", "medium", "hard", "weekly"].forEach(d => POOL[d].forEach(q => { ALL[q.id] = q; }));

  function badgeFor(id) {
    if (id === "streak") return { id, name: "Streak", desc: "Days in a row with all 3 dailies done and 4 minutes flown", color: COLOR.streak, glyph: "flame", kind: "streak" };
    const f = FAMILY[id];
    if (f) return { id, name: f.name, desc: f.desc, color: f.color, glyph: f.glyph, kind: "family" };
    const e = EXTRA[id];
    return e ? { id, name: e.name, desc: e.desc, color: e.color, glyph: e.glyph, kind: e.kind, unit: e.unit, lower: !!e.lower } : null;
  }
  function allBadges() { return Object.keys(FAMILY).map(badgeFor).concat([badgeFor("streak")], Object.keys(EXTRA).map(badgeFor)); }

  // A badge's stored record: { count } for a quest family, { best } for the streak. Returns the tier index (0-3), or -1.
  const tierSteps = id => (id === "streak" ? STREAK_TIER_AT : EXTRA[id] ? EXTRA[id].steps : FAMILY_TIER_AT[id] || [1, 5, 15, 40]);
  const usesBest = id => id === "streak" || (EXTRA[id] && (EXTRA[id].kind === "best" || EXTRA[id].kind === "chain"));
  const tierValue = (id, rec) => (rec ? (usesBest(id) ? rec.best : rec.count) || 0 : 0);
  function tierIndex(id, rec) {
    const v = tierValue(id, rec);
    if (EXTRA[id] && EXTRA[id].lower) return v > 0 ? tierSteps(id).filter(n => v <= n).length - 1 : -1;
    return tierSteps(id).filter(n => v >= n).length - 1;
  }
  // What the next tier needs, e.g. { tier: TIERS[1], at: 5, have: 3 }, or null at Platinum
  function nextTier(id, rec) {
    const k = tierIndex(id, rec) + 1, steps = tierSteps(id);
    return k < steps.length ? { tier: TIERS[k], at: steps[k], have: tierValue(id, rec) } : null;
  }
  // Rarity label from the share of quest players who have a badge (0-100)
  function rarity(pct) {
    return pct < 5 ? "Ultra rare" : pct < 15 ? "Very rare" : pct < 35 ? "Rare" : pct < 60 ? "Uncommon" : "Common";
  }

  // ---------- Dates ----------
  const DAY_MS = 86400000;
  const dayNumber = t => Math.floor(t / DAY_MS);                     // UTC day since 1970-01-01
  const weekNumber = t => Math.floor((dayNumber(t) + 3) / 7);       // weeks start on Monday (1970-01-01 was a Thursday)
  const nextDayAt = t => (dayNumber(t) + 1) * DAY_MS;
  const nextWeekAt = t => ((weekNumber(t) + 1) * 7 - 3) * DAY_MS;

  // The same for everyone on a given day or week. Day 1 of the season is QUEST_START_DAY: the quests step through the generated
  // lists once (183 days, 27 weeks), so nothing repeats for six months. Before the season starts, the first day's quests show.
  const seasonDay = t => Math.max(0, dayNumber(t) - QUEST_START_DAY);
  const seasonWeek = t => Math.max(0, weekNumber(t) - weekNumber(QUEST_START_DAY * DAY_MS));
  function dailyFor(t) {
    const d = seasonDay(t) % QUEST_DAYS;
    return [POOL.easy[d], POOL.medium[d], POOL.hard[d]];
  }
  function weeklyFor(t) { return POOL.weekly[seasonWeek(t) % QUEST_WEEKS]; }

  // ---------- Progress ----------
  // Turns a validated run into the numbers quests count
  function runStats(run, cfg) {
    const meters = Math.max(0, Math.floor(run.meters || 0));
    return {
      meters,
      zone: Traits.zoneAt(meters, cfg).number,
      livesUsed: Math.max(0, Math.floor(run.livesUsed || 0)),
      stardust: Math.max(0, Math.floor(run.stardust || 0)),
      powerups: Math.max(0, Math.floor(run.powerups || 0)),
      horns: Math.max(0, Math.floor(run.horns || 0)),
      nearMisses: Math.max(0, Math.floor(run.nearMisses || 0)),
      cleanSeconds: run.livesUsed ? 0 : Math.floor((run.durationMs || 0) / 1000),
      flySeconds: Math.floor((run.durationMs || 0) / 1000),
      runs: 1,
      playMs: Math.max(0, Math.floor(run.durationMs || 0)),   // toward the streak's 4 minutes a day
    };
  }

  // state: { day, week, daily: { [id]: progress }, weekly: { [id]: progress }, done: [ids], weekDone: [ids], dailiesThisWeek }
  // Applies one run at time t. Returns { state, completed: [quest ids completed by this run] }.
  function applyRun(prev, stats, t) {
    const day = dayNumber(t), week = weekNumber(t);
    const s = prev && prev.week === week ? JSON.parse(JSON.stringify(prev)) : { week, weekly: {}, weekDone: [], dailiesThisWeek: 0 };
    if (s.day !== day) { s.day = day; s.daily = {}; s.done = []; s.playMs = 0; }
    s.playMs = (s.playMs || 0) + (stats.playMs || 0);
    const completed = [];
    const step = (q, store, doneList) => {
      if (doneList.includes(q.id)) return;
      const v = stats[q.metric] || 0;
      store[q.id] = q.scope === "run" ? Math.max(store[q.id] || 0, v) : (store[q.id] || 0) + v;
      if (store[q.id] >= q.target) { store[q.id] = q.target; doneList.push(q.id); completed.push(q.id); }
    };
    dailyFor(t).forEach(q => step(q, s.daily, s.done));
    const dailiesNow = completed.length;
    s.dailiesThisWeek += dailiesNow;
    const w = weeklyFor(t);
    step(w, s.weekly, s.weekDone);
    if (w.metric === "dailies" && !s.weekDone.includes(w.id)) {   // counts completed dailies, not run stats
      s.weekly[w.id] = Math.min(w.target, s.dailiesThisWeek);
      if (s.weekly[w.id] >= w.target) { s.weekDone.push(w.id); completed.push(w.id); }
    }
    return { state: s, completed };
  }

  // Streak: { lastDay, count }. Call when all three dailies of `day` are done.
  function bumpStreak(prev, day) {
    const p = prev || { lastDay: null, count: 0 };
    if (p.lastDay === day) return p;
    return { lastDay: day, count: p.lastDay === day - 1 ? p.count + 1 : 1 };
  }
  // Does this day count toward the streak? state is applyRun's state for that day.
  const dayCounts = st => !!st && st.done.length === 3 && (st.playMs || 0) >= STREAK_PLAY_MS;
  // Daily log for the 7-day strip: { [day]: { done: dailies done, min: minutes flown, counted } }, last 14 days
  function logDay(log, day, st) {
    const out = {};
    Object.keys(log || {}).forEach(k => { if (Number(k) > day - 14) out[k] = log[k]; });
    out[day] = { done: st.done.length, min: Math.floor((st.playMs || 0) / 60000), counted: dayCounts(st) };
    return out;
  }
  // ---------- One run, and the player's quest screen (shared by the server and the browser demo) ----------
  // rec: { quest, badges, streak, log, lives } as stored for a player (any may be null).
  // Returns { rec: the updated record, result: what the run earned, newlyOwned: badge ids owned for the first time }.
  // result: { completed, badges: [{ id, tier }] that reached a new tier, streak, today, playMsToday, streakDay, livesEarned }
  function progressRun(rec, stats, t) {
    const day = dayNumber(t);
    const { state, completed } = applyRun(rec.quest, stats, t);
    const badges = Object.assign({}, rec.badges), tierUps = [], newlyOwned = [];
    const award = (id, change) => {
      const before = tierIndex(id, badges[id]);
      badges[id] = change(Object.assign({ first: t }, badges[id]));
      const after = tierIndex(id, badges[id]);
      if (after > before) tierUps.push({ id, tier: after });
      if (before < 0 && after >= 0) newlyOwned.push(id);
    };
    completed.forEach(id => award(ALL[id].badge, r => Object.assign(r, { count: (r.count || 0) + 1 })));
    // Skill feats and zones: the best a single run has done
    const feats = runFeats(stats);
    Object.keys(feats).forEach(id => { if (feats[id] > ((badges[id] && badges[id].best) || 0)) award(id, r => Object.assign(r, { best: feats[id] })); });
    // Season: days flown per month, and months flown
    const mid = monthBadge(day), days = (rec.days || []).filter(d => d > day - 7);
    if (!days.includes(day)) {
      days.push(day);
      if (mid) {
        award(mid, r => Object.assign(r, { count: (r.count || 0) + 1 }));
        if (badges[mid].count === 1) award("season", r => Object.assign(r, { count: (r.count || 0) + 1 }));
      }
    }
    // Recent quest completions (7 days), so the next run saved on-chain can carry them even if some runs weren't saved
    const recent = (rec.recent || []).filter(e => e.d > day - 7).concat(completed.map(id => ({ q: id, f: ALL[id].badge, d: day })));
    // The streak grows once per day, on the run that makes the day count (3 dailies + 4 minutes flown)
    let streak = rec.streak, streakDay = null, livesEarned = 0, lives = rec.lives || 0;
    if (dayCounts(state) && !(streak && streak.lastDay === day)) {
      streak = bumpStreak(streak, day);
      streakDay = streak.count;
      if (((badges.streak && badges.streak.best) || 0) < streak.count) award("streak", r => Object.assign(r, { best: streak.count }));
      livesEarned = streakLives(streak.count);   // every 3rd day banks streak lives
      lives += livesEarned;
    }
    return {
      rec: { quest: state, badges, streak, log: logDay(rec.log, day, state), lives, days, recent },
      result: { completed, badges: tierUps, streak: currentStreak(streak, t), today: state.done.length, playMsToday: state.playMs, streakDay, livesEarned },
      newlyOwned,
    };
  }

  // What one run did toward the skill and zone badges
  function runFeats(st) {
    const m = st.meters || 0, nm = st.nearMisses || 0;
    return {
      graze: nm,
      ghost: st.livesUsed ? 0 : m,
      hairs: m >= 1000 ? Math.floor((nm * 1000) / m) : 0,
      explorer: Math.min(st.zone || 1, 5),
      looper: (st.zone || 1) > 5 ? st.zone : 0,
    };
  }
  // The month badge for a day, if that day is in the season
  function monthBadge(day) {
    if (day < QUEST_START_DAY || day >= QUEST_START_DAY + QUEST_DAYS) return null;
    const id = "m" + monthOfDay(day).replace("-", "");
    return EXTRA[id] ? id : null;
  }

  // A badge with its look, record and tier
  function badgeView(id, rec) {
    const b = badgeFor(id);
    if (!b) return null;
    const tier = tierIndex(id, rec), next = nextTier(id, rec);
    return Object.assign(b, { count: (rec && rec.count) || 0, best: (rec && rec.best) || 0, first: (rec && rec.first) || null, tier,
      next: next && { tier: next.tier.id, at: next.at, have: next.have } });
  }

  // The Quests screen for a player. extra: { pin, players, owners: { [badge id]: number of owners } }
  function questView(rec, t, extra) {
    const x = extra || {}, day = dayNumber(t), week = weekNumber(t);
    const state = rec.quest, badges = rec.badges, streak = rec.streak, log = rec.log;
    const today = state && state.day === day ? state : null, thisWeek = state && state.week === week ? state : null;
    const view = (q, progress, done) => ({ id: q.id, title: q.title, desc: q.desc, difficulty: q.difficulty, kind: q.kind,
      target: q.target, progress: Math.min(q.target, progress || 0), done: !!done, badge: badgeView(q.badge, badges && badges[q.badge]) });
    const w = weeklyFor(t), cur = currentStreak(streak, t), ids = allBadges().map(b => b.id);
    const rarity = {};
    ids.forEach(id => { rarity[id] = x.players ? Math.round((1000 * ((x.owners && x.owners[id]) || 0)) / x.players) / 10 : 0; });
    return {
      daily: dailyFor(t).map(q => view(q, today && today.daily[q.id], today && today.done.includes(q.id))),
      weekly: view(w, thisWeek && (w.metric === "dailies" ? thisWeek.dailiesThisWeek : thisWeek.weekly[w.id]), thisWeek && thisWeek.weekDone.includes(w.id)),
      streak: cur,
      nextStreakBadge: STREAK_TIER_AT.find(n => n > Math.max(cur, (badges && badges.streak && badges.streak.best) || 0)) || null,
      last7: Array.from({ length: 7 }, (_, k) => {
        const d = day - 6 + k, e = log && log[d];
        return Object.assign({ day: d, done: 0, min: 0, counted: false }, typeof e === "number" ? { done: e, counted: e >= 3 } : e);
      }),
      playMsToday: (today && today.playMs) || 0, streakPlayMs: STREAK_PLAY_MS,
      todayCounted: !!(streak && streak.lastDay === day),
      bestStreak: Math.max(cur, (badges && badges.streak && badges.streak.best) || 0),
      bankLives: rec.lives || 0, nextLives: nextStreakLives(cur),
      badges: ids.map(id => badgeView(id, badges && badges[id])).filter(b => b.tier >= 0),
      rarity, players: x.players || 0,
      pin: x.pin && badges && tierIndex(x.pin, badges[x.pin]) >= 0 ? x.pin : null,
      dailyResetAt: nextDayAt(t), weeklyResetAt: nextWeekAt(t), serverTime: t,
    };
  }

  // A streak is broken if yesterday's dailies weren't all done
  const currentStreak = (s, t) => (s && s.lastDay != null && s.lastDay >= dayNumber(t) - 1 ? s.count : 0);

  return { EXTRA, MONTHS, ZONE_NAMES, runFeats, monthBadge, monthOfDay, POOL, QUEST_START_DAY, QUEST_DAYS, QUEST_WEEKS, FAMILY, FAMILY_TIER_AT, tierSteps, STREAKS, STREAK_PLAY_MS, STREAK_BLOCK, streakLives, nextStreakLives, dayCounts, ALL, TIERS, STREAK_TIER_AT, GLYPH_PATHS, SHAPE_PATHS,
    badgeFor, allBadges, tierIndex, nextTier, rarity, dayNumber, weekNumber, nextDayAt, nextWeekAt,
    dailyFor, weeklyFor, runStats, applyRun, bumpStreak, logDay, currentStreak, progressRun, badgeView, questView };
});
