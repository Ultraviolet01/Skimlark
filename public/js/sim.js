/*
 * The run itself, as a deterministic simulation: steering, obstacles, collisions, near misses, pickups, lives and
 * distance. No drawing, no clocks, no Math.random: a seeded generator and fixed 60 Hz ticks. The browser runs it to
 * play (js/game.js draws what it says), and the server runs the very same file to replay a run from its recorded
 * inputs before the referee signs anything. Same seed + same inputs = the same run, to the bit, in every engine
 * (only + - * / and Math.sqrt touch the numbers, which IEEE 754 makes exact everywhere).
 *
 * Input, one per tick: where the player wants the rocket (x, y), in 1/64ths of a world unit. The simulation moves the
 * rocket toward it no faster than the game's top steering speed, so recorded inputs can't teleport the rocket.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./config.js"), require("./traits.js"));
  else root.SkimSim = factory(root.SkimConfig, root.SkimTraits);
})(typeof self !== "undefined" ? self : this, function (config, Traits) {
  const G = config.game, P = G.pickups;
  const HZ = 60, DT = 1 / HZ;
  const Q = 64;                         // input resolution: 1/64 of a world unit (exact in binary)

  // ---------- Tuning (shared with the drawing code in js/game.js) ----------
  const BOUND_X = 7, BOUND_Y = 4.2;
  const HIT_R = 0.6, HIT_OFFSET_Y = 0.35;
  const STEER_SPEED = 14, MAX_UP = 10;
  const MAX_VX = 25, MAX_VY = 20;       // fastest any control (keys, mouse, touch) can move the rocket, before speed-up scaling
  const NEAR_MISS_MARGIN = 1.3;
  const SPAWN_Z = -260, DESPAWN_Z = 12;
  const START_SPACING = 30, MIN_SPACING = 11, SPACING_SHRINK = 0.003;
  const CLUSTER_START = 120, TRIPLE_START = 400;
  const SAFE_MARGIN = 1.2;
  const BREATHER_M = 45;
  const ZONE_RAMP_M = 800;
  const ZONE_RULES = {
    outer: { rock: 0.55, huge: 0.15, drift: 1.5, rockDrift: 0 },
    belt: { rock: 0.92, huge: 0.24, drift: 1.0, rockDrift: 0.3 },
    drift: { rock: 0.3, huge: 0.08, drift: 4.5, rockDrift: 1.5 },
    deep: { rock: 0.6, huge: 0.2, drift: 2.0, rockDrift: 0.5 },
    milky: { rock: 0.5, huge: 0.22, drift: 2.5, rockDrift: 0.8 },
  };
  const DEBRIS = { plate: 0.9, tube: 1.0, shard: 0.7 };   // hit radius at scale 1
  const DEBRIS_KINDS = Object.keys(DEBRIS);
  // Rocket + rider shape, for pickups (relative to the player)
  const BODY = { front: -1.9, back: 1.4, hullR: 0.45, riderZ: 0.15, riderHalfW: 0.65, riderBottom: 0.3, riderTop: 1.95 };
  // Pickups
  const TYPES = {
    dash: { seconds: P.dashSeconds }, magnet: { seconds: P.magnetSeconds }, slow: { seconds: P.slowSeconds },
    nova: { seconds: 0 }, radar: { seconds: P.radarSeconds, zones: ["deep"] }, mystery: { seconds: 0 },
  };
  const WEIGHTS = { dash: 1, magnet: 1, slow: 1, nova: 0.6, radar: 1.2, mystery: 0.8 };
  const WAVE = [0, 0.644217687237691, 0.9854497299884601, 0.8632093666488739, 0.3349881501559051, -0.35078322768961984,
    -0.8715757724135877, -0.9824526126243326, -0.6312666378723216, 0.016813900484349713, 0.6569865987187891];   // sin(0.7 i)

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const len = (x, y, z) => Math.sqrt(x * x + y * y + (z || 0) * (z || 0));

  // mulberry32: small, fast, and the same everywhere (32-bit integer maths only)
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // The run's seed from its id (FNV-1a), so the browser and the server agree without sending it
  function seedOf(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h >>> 0;
  }

  function allowedTypes(zoneId, onField) {
    return Object.keys(TYPES).filter(t => (!TYPES[t].zones || TYPES[t].zones.includes(zoneId)) && !(onField || []).includes(t));
  }
  function pickType(types, r) {
    const total = types.reduce((s, t) => s + WEIGHTS[t], 0);
    let x = r * total;
    for (const t of types) { x -= WEIGHTS[t]; if (x <= 0) return t; }
    return types[types.length - 1];
  }
  function zoneRulesAt(z) {
    const cur = ZONE_RULES[z.zone.id] || ZONE_RULES.outer;
    if (z.number <= 1) return cur;
    const zones = G.zones;
    const prev = ZONE_RULES[zones[(z.index - 1 + zones.length) % zones.length].id] || ZONE_RULES.outer;
    const t = clamp(z.intoZone / ZONE_RAMP_M, 0, 1);
    if (t >= 1) return cur;
    const out = {};
    for (const k in cur) out[k] = prev[k] + (cur[k] - prev[k]) * t;
    return out;
  }
  // Does a pickup touch the rocket or its rider this tick (along its whole move, so fast flying can't skip one)?
  function touches(item, prevZ, p, py) {
    const ir = item.kind === "power" ? 0.7 : item.kind === "horn" ? 0.65 : 0.6;
    const zlo = Math.min(prevZ, item.z), zhi = Math.max(prevZ, item.z);
    const gapZ = (a, b) => (zhi < a ? a - zhi : zlo > b ? zlo - b : 0);
    const dx = item.x - p.x;
    const r = item.kind === "power" ? 1.4 : item.kind === "horn" ? 1.45 : 1.2;
    if (len(dx, item.y - py, gapZ(p.z, p.z)) < r) return true;
    if (len(dx, item.y - p.y, gapZ(p.z + BODY.front, p.z + BODY.back)) < BODY.hullR + ir) return true;
    const ex = Math.max(0, Math.abs(dx) - BODY.riderHalfW);
    const ey = Math.max(0, item.y - (p.y + BODY.riderTop), (p.y + BODY.riderBottom) - item.y);
    return len(ex, ey, gapZ(p.z + BODY.riderZ - 0.3, p.z + BODY.riderZ + 0.3)) < ir;
  }

  // opts: { seed, bank (streak lives in stock) }
  function create(opts) {
    const rand01 = rng(opts.seed);
    const rand = (a, b) => a + rand01() * (b - a);
    let nextId = 1;
    const s = {
      tick: 0, distance: 0, dead: false, nearMisses: 0,
      player: { x: 0, y: 0, z: 0, px: 0, py: 0 },
      obstacles: [], items: [],
      active: { dash: 0, magnet: 0, slow: 0, radar: 0 }, activeMax: {},
      lives: 0, meter: 0, runDust: 0, revive: 0, powerups: 0, horns: 0, livesUsed: 0,
      bankLives: Math.max(0, Math.floor(opts.bank) || 0), bankUsed: 0, speed: G.baseSpeed,
    };
    let sinceSpawn = 0, nextSpacing = START_SPACING;
    const safe = { x: 0, y: 0 };
    let nextDust = P.firstAt, nextPower = P.firstAt + rand(0, 3), nextHorn = P.firstAt + rand(30, 60);
    let events = [];
    const emit = (type, data) => events.push(Object.assign({ type }, data));

    const meters = () => Math.floor(s.distance / G.unitsPerMeter);
    const baseSpeed = () => Traits.speedAt(meters());
    const speedScale = () => Math.max(1, baseSpeed() / G.rampSpeed);
    const steerScale = () => Math.min(1.8, Math.sqrt(speedScale()));
    const spawnZ = () => -Math.min(880, Math.max(260, baseSpeed() * 2.4));
    const currentSpacing = () => Math.max(START_SPACING - meters() * SPACING_SHRINK, MIN_SPACING * speedScale());
    const speedFactor = () => (s.active.dash > 0 ? P.dashSpeedMult : 1) * (s.active.slow > 0 ? P.slowSpeedMult : 1);
    const zoneNow = () => Traits.zoneAt(meters());

    // ---------- Obstacles ----------
    function makeObstacle(rules) {
      let kind, scale, hitR, vx = 0, vy = 0, huge = false;
      if (rand01() < rules.rock) {
        kind = "rock";
        huge = rand01() < rules.huge;
        scale = huge ? rand(2.2, 2.8) : rand(0.9, 1.7);
        hitR = scale * 0.9;
        if (rules.rockDrift && !huge) { vx = rand(-rules.rockDrift, rules.rockDrift); vy = rand(-rules.rockDrift, rules.rockDrift); }
      } else {
        kind = DEBRIS_KINDS[Math.floor(rand01() * DEBRIS_KINDS.length)];
        scale = rand(0.9, 1.4);
        hitR = DEBRIS[kind] * scale;
        vx = rand(-rules.drift, rules.drift); vy = rand(-rules.drift, rules.drift);
      }
      return { id: nextId++, kind, scale, hitR, vx, vy, huge, passed: false, gone: false, x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0 };
    }
    function nearBoundary(arrivalM) {
      const z = Traits.zoneAt(arrivalM);
      const b = BREATHER_M * speedScale();
      return (z.number > 1 && z.intoZone < b) || z.endMeters - arrivalM < b;
    }
    function spawnGroup(z) {
      const speed = baseSpeed();
      const spacing = nextSpacing;
      const reach = (spacing / speed) * Math.min(STEER_SPEED, MAX_UP) * steerScale() * 0.7 + 1;
      safe.x = clamp(safe.x + rand(-reach, reach), -BOUND_X + 0.8, BOUND_X - 0.8);
      safe.y = clamp(safe.y + rand(-reach, reach), -BOUND_Y + 0.8, BOUND_Y - 0.8);
      const m = meters();
      let count = 1;
      if (m > CLUSTER_START && rand01() < Math.min(0.6, (m - CLUSTER_START) / 500)) count = 2;
      if (m > TRIPLE_START && rand01() < Math.min(0.4, (m - TRIPLE_START) / 800)) count = 3;
      const arrive = -z / speed;
      const arrivalM = m + Math.floor(-z / G.unitsPerMeter);
      if (nearBoundary(arrivalM)) { nextSpacing = currentSpacing(); return; }
      const rules = zoneRulesAt(Traits.zoneAt(arrivalM));
      for (let n = 0; n < count; n++) {
        const o = makeObstacle(rules);
        for (let t = 0; t < 8; t++) {
          let x, y;
          if (n === 0 && rand01() < 0.35) { x = s.player.x + rand(-1, 1); y = s.player.y + HIT_OFFSET_Y + rand(-1, 1); }
          else { x = rand(-BOUND_X - 1, BOUND_X + 1); y = rand(-BOUND_Y - 1, BOUND_Y + 1); }
          const dx = x - safe.x, dy = y - (safe.y + HIT_OFFSET_Y), need = o.hitR + HIT_R + SAFE_MARGIN;
          if (dx * dx + dy * dy < need * need) continue;
          o.x = o.px = x - o.vx * arrive; o.y = o.py = y - o.vy * arrive; o.z = o.pz = z + rand(-3, 3);
          s.obstacles.push(o);
          emit("spawn", { o });
          break;
        }
      }
      nextSpacing = currentSpacing() * rand(0.85, 1.2) * (count > 1 ? 1.3 : 1);
    }
    function smash(o) { if (o.gone) return; o.gone = true; emit("smash", { o }); }

    // ---------- Pickups ----------
    function addItem(kind, type, x, y, z) {
      const item = { id: nextId++, kind, type, x, y, z, px: x, py: y, pz: z, homing: false };
      s.items.push(item);
      emit("item", { item });
      return item;
    }
    function spawnDustPattern() {
      const n = Math.floor(rand(5, 11));
      const x0 = rand(-BOUND_X + 0.5, BOUND_X - 0.5), y0 = rand(-BOUND_Y + 0.5, BOUND_Y - 0.5);
      const shape = Math.floor(rand01() * 3);   // 0 line, 1 wave, 2 diagonal
      const dx = rand(-0.5, 0.5), dy = rand(-0.4, 0.4);
      const z0 = spawnZ();
      for (let i = 0; i < n; i++) {
        let x = x0, y = y0;
        if (shape === 1) x = x0 + WAVE[i] * 2.2;
        if (shape === 2) { x = x0 + dx * i; y = y0 + dy * i; }
        addItem("stardust", null, clamp(x, -BOUND_X, BOUND_X), clamp(y, -BOUND_Y, BOUND_Y) + HIT_OFFSET_Y, z0 - i * 5);
      }
    }
    function spawnPower(zoneId) {
      const types = allowedTypes(zoneId, s.items.filter(i => i.kind === "power").map(i => i.type));
      if (!types.length) return;
      const type = pickType(types, rand01());
      addItem("power", type, rand(-BOUND_X * 0.75, BOUND_X * 0.75), rand(-BOUND_Y * 0.75, BOUND_Y * 0.75) + HIT_OFFSET_Y, spawnZ());
    }
    function addStardust(n) {
      s.runDust += n; s.meter += n;
      let gained = false;
      while (s.meter >= P.stardustPerLife && s.lives < P.maxLives) { s.meter -= P.stardustPerLife; s.lives++; gained = true; }
      if (s.lives >= P.maxLives) s.meter = Math.min(s.meter, P.stardustPerLife);
      if (gained) emit("life");
    }
    function activate(type, zoneId, fromMystery) {
      if (type === "mystery") return activate(pickType(allowedTypes(zoneId, []).filter(t => t !== "mystery"), rand01()), zoneId, true);
      if (type === "nova") {
        for (const o of s.obstacles) if (!o.huge && o.z > -230) smash(o);
        emit("power", { power: type, fromMystery, extending: false });
        return;
      }
      const extending = s.active[type] > 0;
      s.active[type] = (extending ? s.active[type] : 0) + TYPES[type].seconds;
      s.activeMax[type] = s.active[type];
      emit("power", { power: type, fromMystery, extending });
    }
    function collect(item, zoneId) {
      if (item.kind === "stardust") addStardust(1);
      else if (item.kind === "horn") { s.horns++; addStardust(P.hornStardust); }
      else { s.powerups++; activate(item.type, zoneId); }
      emit("collect", { item });
    }
    function tryUseLife() {
      if (s.lives <= 0 && s.bankLives <= 0) return false;
      const fromBank = s.lives <= 0;
      if (fromBank) { s.bankLives--; s.bankUsed++; } else s.lives--;
      s.livesUsed++;
      s.revive = P.reviveSeconds;
      addStardust(0);
      emit("lifeUsed", { fromBank });
      return true;
    }
    function updatePickups(speed, zoneId) {
      const t = s.tick * DT;
      for (const k in s.active) if (s.active[k] > 0) s.active[k] = Math.max(0, s.active[k] - DT);
      if (s.revive > 0) s.revive = Math.max(0, s.revive - DT);
      if (t >= nextDust) { spawnDustPattern(); nextDust = t + rand(2.5, 4.5); }
      if (t >= nextPower) { spawnPower(zoneId); nextPower = t + rand(P.powerGapMin, P.powerGapMax); }
      if (t >= nextHorn) { addItem("horn", null, rand(-BOUND_X + 0.5, BOUND_X - 0.5), rand(-BOUND_Y + 0.5, BOUND_Y - 0.5) + HIT_OFFSET_Y, spawnZ()); nextHorn = t + rand(80, 140); }
      const p = s.player, py = p.y + HIT_OFFSET_Y;
      const magnet = s.active.magnet > 0;
      const kept = [];
      for (const item of s.items) {
        item.px = item.x; item.py = item.y; item.pz = item.z;
        if (magnet && item.kind !== "power" && !item.homing && item.z > -45 && item.z < 3 && len(item.x - p.x, item.y - py) < P.magnetRadius) item.homing = true;
        const prevZ = item.z;
        if (item.homing) {
          const k = Math.min(1, DT * 9);
          item.x += (p.x - item.x) * k; item.y += (py - item.y) * k; item.z += (p.z - item.z) * k;
        } else item.z += speed * DT;
        if (touches(item, prevZ, p, py)) { collect(item, zoneId); continue; }
        if (item.z > DESPAWN_Z) { emit("despawn", { item }); continue; }
        kept.push(item);
      }
      s.items = kept;
    }

    // ---------- Start: the first groups are already out there ----------
    for (let z = -90; z > SPAWN_Z; z -= START_SPACING) spawnGroup(z);

    // One tick. qx, qy: where the player wants the rocket, in 1/64 units.
    function step(qx, qy) {
      if (s.dead) return;
      s.tick++;
      const speed = baseSpeed() * speedFactor();
      s.speed = speed;
      const zoneId = zoneNow().zone.id;
      updatePickups(speed, zoneId);

      // Steering: toward the wanted spot, no faster than the rocket can move
      const p = s.player, ss = steerScale();
      p.px = p.x; p.py = p.y;
      const tx = clamp(qx / Q, -BOUND_X, BOUND_X), ty = clamp(qy / Q, -BOUND_Y, BOUND_Y);
      const mx = MAX_VX * ss * DT, my = MAX_VY * ss * DT;
      p.x = clamp(p.x + clamp(tx - p.x, -mx, mx), -BOUND_X, BOUND_X);
      p.y = clamp(p.y + clamp(ty - p.y, -my, my), -BOUND_Y, BOUND_Y);

      s.distance += speed * DT;
      sinceSpawn += speed * DT;
      if (sinceSpawn >= nextSpacing) { sinceSpawn = 0; spawnGroup(spawnZ()); }

      // Obstacles: move, collide, near misses
      const px = p.x, py = p.y + HIT_OFFSET_Y, pz = p.z;
      for (const o of s.obstacles) {
        o.px = o.x; o.py = o.y; o.pz = o.z;
        if (o.gone) continue;
        const prevZ = o.z;
        o.z += speed * DT; o.x += o.vx * DT; o.y += o.vy * DT;
        const zc = prevZ <= pz && o.z >= pz ? pz : (Math.abs(pz - o.z) < Math.abs(pz - prevZ) ? o.z : prevZ);
        const dx = px - o.x, dy = py - o.y, dz = pz - zc;
        const r = HIT_R + o.hitR;
        if (dx * dx + dy * dy + dz * dz < r * r) {
          if (s.active.dash > 0 || s.revive > 0) { smash(o); continue; }
          if (tryUseLife()) { for (const q of s.obstacles) if (q.z > -45) smash(q); continue; }
          s.dead = true;
          emit("dead");
          break;
        }
        if (!o.passed && prevZ < pz && o.z >= pz) {
          o.passed = true;
          const near = r + NEAR_MISS_MARGIN;
          if (dx * dx + dy * dy < near * near) { s.nearMisses++; emit("nearMiss"); }
        }
      }
      s.obstacles = s.obstacles.filter(o => {
        if (o.gone) return false;
        if (o.z > DESPAWN_Z) { emit("despawn", { o }); return false; }
        return true;
      });
    }

    return {
      state: s, step, meters, baseSpeed, speedScale, steerScale, spawnZ,
      drain() { const e = events; events = []; return e; },
      result() {
        return { meters: meters(), nearMisses: s.nearMisses, durationMs: Math.round(s.tick * 1000 / HZ), ticks: s.tick, dead: s.dead,
          stardust: s.runDust, powerups: s.powerups, horns: s.horns, livesUsed: s.livesUsed, bankLivesUsed: s.bankUsed,
          score: Traits.computeScore(meters(), s.nearMisses) };
      },
    };
  }

  // ---------- Input log: per tick (x, y) in 1/64 units, delta-coded, run-length packed, as base64url ----------
  // Stream of varints: zigzag(dx), zigzag(dy), repeat count. Most ticks repeat the last move, so runs stay small.
  const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  function encode(xs, ys) {
    const bytes = [];
    const varint = v => { while (v >= 128) { bytes.push((v & 127) | 128); v = Math.floor(v / 128); } bytes.push(v); };
    const zz = v => (v < 0 ? -2 * v - 1 : 2 * v);
    let lx = 0, ly = 0, i = 0;
    while (i < xs.length) {
      const dx = xs[i] - lx, dy = ys[i] - ly;
      let n = 1;
      while (i + n < xs.length && xs[i + n] - xs[i + n - 1] === dx && ys[i + n] - ys[i + n - 1] === dy) n++;
      varint(zz(dx)); varint(zz(dy)); varint(n);
      lx = xs[i + n - 1]; ly = ys[i + n - 1]; i += n;
    }
    let out = "";
    for (let j = 0; j < bytes.length; j += 3) {
      const a = bytes[j], b = bytes[j + 1], c = bytes[j + 2];
      out += B64[a >> 2] + B64[((a & 3) << 4) | ((b || 0) >> 4)];
      if (b !== undefined) out += B64[((b & 15) << 2) | ((c || 0) >> 6)];
      if (c !== undefined) out += B64[c & 63];
    }
    return out;
  }
  // Returns { xs, ys } or null if malformed. maxTicks bounds the work a request can cause.
  function decode(str, maxTicks) {
    if (typeof str !== "string" || !/^[A-Za-z0-9_-]*$/.test(str)) return null;
    const bytes = [];
    let buf = 0, bits = 0;
    for (let i = 0; i < str.length; i++) {
      buf = ((buf << 6) | B64.indexOf(str[i])) & 0xffff; bits += 6;
      if (bits >= 8) { bits -= 8; bytes.push((buf >> bits) & 255); }
    }
    let k = 0;
    const varint = () => {
      let v = 0, mul = 1;
      for (let n = 0; n < 6; n++) {
        if (k >= bytes.length) return -1;
        const b = bytes[k++];
        v += (b & 127) * mul;
        if (b < 128) return v;
        mul *= 128;
      }
      return -1;
    };
    const unz = v => (v % 2 ? -(v + 1) / 2 : v / 2);
    const xs = [], ys = [];
    let x = 0, y = 0;
    while (k < bytes.length) {
      const a = varint(), b = varint(), n = varint();
      if (a < 0 || b < 0 || n < 1) return null;
      if (xs.length + n > maxTicks) return null;
      const dx = unz(a), dy = unz(b);
      for (let j = 0; j < n; j++) { x += dx; y += dy; xs.push(x); ys.push(y); }
    }
    return { xs, ys };
  }

  // Replay a whole run: what the server does before it signs. Stops at the crash (inputs after it don't count).
  function replay({ seed, bank, inputs, maxTicks }) {
    const log = decode(inputs, maxTicks || 1e6);
    if (!log) return null;
    const sim = create({ seed, bank });
    for (let i = 0; i < log.xs.length && !sim.state.dead; i++) { sim.step(log.xs[i], log.ys[i]); sim.drain(); }
    return sim.result();
  }

  return { HZ, DT, Q, BOUND_X, BOUND_Y, HIT_R, HIT_OFFSET_Y, STEER_SPEED, MAX_UP, TYPES, allowedTypes, pickType,
    seedOf, create, encode, decode, replay, rng };
});
