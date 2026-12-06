/*
 * Rocket looks. One per pilot, matching the pilot's colour. Looks only: nothing here changes speed, hitbox or score.
 * Every pilot's rocket flies exactly the same.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SkimLooks = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const STANDARD = {
    id: "standard", name: "Standard rocket",
    hull: 0xe9e4d8, trim: 0xff7a2f, dark: 0x2b3340, metal: 0.3, glow: 0, glowColor: 0x000000,
    flame: 0xffb84d, exhaust: [1, 0.72, 0.3], extra: null, trail: null,
  };

  // Trail styles (see game.js updateTrail): flame, glow, spark ... each pilot has a soft glow in its colour
  const LOOKS = {
    rookie: Object.assign({}, STANDARD, { id: "rookie", name: "Rookie's rocket", hull: 0xff9a3c, trim: 0x22a597, dark: 0x5a2a0a, flame: 0xffd23d,
      exhaust: [1, 0.65, 0.2], trail: { name: "Rookie glow", style: "glow", color: 0xff9a3c } }),
    blaster: Object.assign({}, STANDARD, { id: "blaster", name: "Blaster's rocket", hull: 0xd62f3d, trim: 0xffd24d, dark: 0x2a0a10, flame: 0xff8a6a,
      exhaust: [1, 0.35, 0.3], trail: { name: "Blaster sparks", style: "spark", color: 0xff4d5e } }),
    ace: Object.assign({}, STANDARD, { id: "ace", name: "Ace's rocket", hull: 0x3fd0c9, trim: 0x8a5a34, dark: 0x0a3a38, flame: 0x9ffcf5,
      exhaust: [0.4, 0.95, 0.9], trail: { name: "Ace wind", style: "wind", color: 0x9ffcf5 } }),
  };


  // The three first pilots have hand-tuned rocket looks. Any pilot added later gets one made from its own colours.
  const hex = c => parseInt(String(c).replace("#", ""), 16);
  function forPilot(id) {
    if (LOOKS[id]) return LOOKS[id];
    const art = (typeof window !== "undefined" ? window : globalThis).SkimArt, p = art && art.PILOTS.find(x => x.id === id);
    if (!p) return STANDARD;
    const ex = [0, 1, 2].map(i => parseInt(String(p.glow).slice(1 + i * 2, 3 + i * 2), 16) / 255);
    return (LOOKS[id] = Object.assign({}, STANDARD, { id, name: p.name + "'s rocket", hull: hex(p.shell), trim: hex(p.trim), dark: hex(p.suitDark), flame: hex(p.glow),
      exhaust: ex, trail: { name: p.name + " glow", style: "glow", color: hex(p.shell) } }));
  }
  return { STANDARD, LOOKS, forPilot };
});
