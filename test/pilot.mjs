// A test autopilot: flies a real run through the game's simulation and returns the recorded inputs, exactly as the
// browser would send them. "dodge" steers to the clearest spot ahead; "still" sits in the middle and soon crashes.
import { createRequire } from "node:module";
const Sim = createRequire(import.meta.url)("../public/js/sim.js");

export function fly(seed, { bank = 0, ticks = 60 * 30, mode = "dodge" } = {}) {
  const sim = Sim.create({ seed, bank });
  const xs = [], ys = [];
  while (!sim.state.dead && sim.state.tick < ticks) {
    let tx = 0, ty = 0;
    if (mode === "dodge") {
      const p = sim.state.player, near = sim.state.obstacles.filter((o) => o.z > -45 && o.z < 2);
      let best = -Infinity;
      for (let gx = -7; gx <= 7; gx += 0.5) for (let gy = -4; gy <= 4; gy += 0.5) {
        let clear = 1e9;
        for (const o of near) clear = Math.min(clear, Math.hypot(gx - o.x, gy + 0.35 - o.y) - o.hitR);
        const score = clear - 0.05 * Math.hypot(gx - p.x, gy - p.y);
        if (score > best) { best = score; tx = gx; ty = gy; }
      }
    }
    const qx = Math.round(tx * Sim.Q), qy = Math.round(ty * Sim.Q);
    xs.push(qx); ys.push(qy); sim.step(qx, qy); sim.drain();
  }
  return { inputs: Sim.encode(xs, ys), result: sim.result(), xs, ys };
}
export { Sim };
