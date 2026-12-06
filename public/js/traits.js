/*
 * Game maths shared by the browser (window.SkimTraits), the server and the tests: the speed curve, how far a run of a
 * given length can possibly get, and the zones. (The file keeps its old name; it no longer deals with any traits.)
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./config.js"));
  else root.SkimTraits = factory(root.SkimConfig);
})(typeof self !== "undefined" ? self : this, function (config) {
  // Points: 1 point per metre flown, plus 50 for every near miss. The server uses this same function to rank runs.
  const NEAR_MISS_POINTS = 50;
  const computeScore = (meters, nearMisses) => Math.max(0, Math.floor(meters)) + NEAR_MISS_POINTS * Math.max(0, Math.floor(nearMisses || 0));
  // Most near misses a run of this length can really have: each obstacle can give one, and they come at least a few metres apart
  const maxNearMisses = meters => Math.floor(Math.max(0, meters) / 5) + 3;

  // World speed (units/s) at a distance (m): a quick ramp, then a slower climb that never stops.
  function speedAt(meters, cfg) {
    const g = (cfg || config).game, m = Math.max(0, meters);
    const rampEnd = (g.rampSpeed - g.baseSpeed) / g.speedPerMeter;
    if (m <= rampEnd) return g.baseSpeed + m * g.speedPerMeter;
    return g.rampSpeed + g.lateGrowth * Math.sqrt(m - rampEnd);
  }

  // Upper bound on distance (meters) reachable in `seconds`: the speed curve plus every Dash a run could
  // get (one power-up per powerGapMin seconds from firstAt, each worth dashSeconds), plus 2% for frame timing.
  function maxPossibleMeters(seconds, cfg) {
    const g = (cfg || config).game, pk = g.pickups;
    const dt = 0.02;
    let units = 0, dashLeft = 0, nextDash = pk ? pk.firstAt : Infinity;
    for (let t = 0; t < seconds; t += dt) {
      if (pk && t >= nextDash) { dashLeft += pk.dashSeconds; nextDash += pk.powerGapMin; }
      const speed = speedAt(units / g.unitsPerMeter, cfg) * (dashLeft > 0 ? pk.dashSpeedMult : 1);
      units += speed * dt;
      dashLeft = Math.max(0, dashLeft - dt);
    }
    return Math.floor((units * 1.02) / g.unitsPerMeter);
  }

  // Distance (m) an ideal run has covered after `seconds` (no pickups). Built once as a table of
  // whole seconds, extended on demand, and interpolated.
  const distTable = { cfg: null, meters: [0], units: 0, t: 0 };
  function metersAtSeconds(seconds, cfg) {
    const c = cfg || config, g = c.game;
    if (distTable.cfg !== c) { distTable.cfg = c; distTable.meters = [0]; distTable.units = 0; distTable.t = 0; }
    const need = Math.ceil(Math.max(0, seconds)) + 1;
    const dt = 0.02, perSecond = Math.round(1 / dt);
    while (distTable.meters.length <= need) {
      for (let i = 0; i < perSecond; i++) distTable.units += speedAt(distTable.units / g.unitsPerMeter, c) * dt;
      distTable.meters.push(distTable.units / g.unitsPerMeter);
    }
    const s = Math.max(0, seconds), k = Math.floor(s), f = s - k;
    return distTable.meters[k] + (distTable.meters[k + 1] - distTable.meters[k]) * f;
  }

  // Length in minutes of the k-th zone of a run (k = 0, 1, 2 ...): 2, 4, 8, 14, 22, 32 ...
  function zoneMinutes(k, cfg) {
    const g = (cfg || config).game;
    return g.zoneFirstMinutes + g.zoneGrowthMinutes * (k * (k + 1)) / 2;
  }
  function zoneStartSeconds(k, cfg) {
    let s = 0;
    for (let j = 0; j < k; j++) s += zoneMinutes(j, cfg) * 60;
    return s;
  }
  function zoneStartMeters(k, cfg) { return metersAtSeconds(zoneStartSeconds(k, cfg), cfg); }

  // Which zone a distance falls in. Zones repeat in order; loop counts from 1.
  function zoneAt(meters, cfg) {
    const zones = (cfg || config).game.zones;
    const m = Math.max(0, meters);
    let k = 0;
    while (zoneStartMeters(k + 1, cfg) <= m) k++;
    const start = zoneStartMeters(k, cfg);
    return { index: k % zones.length, zone: zones[k % zones.length], loop: Math.floor(k / zones.length) + 1,
      number: k + 1, intoZone: m - start, startMeters: start, endMeters: zoneStartMeters(k + 1, cfg) };
  }

  return { NEAR_MISS_POINTS, computeScore, maxNearMisses, speedAt, maxPossibleMeters, metersAtSeconds, zoneAt, zoneMinutes, zoneStartSeconds, zoneStartMeters };
});
