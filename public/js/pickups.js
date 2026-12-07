/*
 * Pickups: collectibles (Stardust, Golden Horn) and power-ups (Dash, Magnet, Slow-Mo, Nova, Radar, Mystery Box).
 * Their rules run in the deterministic simulation (js/sim.js); this file draws them and their HUD.
 *
 * - Nothing spawns before pickups.firstAt seconds; pickups can appear anywhere, risky spots included.
 * - The same power-up type is never on screen twice at once.
 * - Picking up a power-up that is already running adds its base time on top.
 * - Every stardustPerLife Stardust gives an extra life (max maxLives). A crash with a life in stock
 *   uses it: the run continues with reviveSeconds of protection.
 * - Radar only appears in the Deep Cosmic Zone.
 * Tuning lives in js/config.js (game.pickups).
 */
(function (root) {
  const P = root.SkimConfig.game.pickups;

  const TYPES = {
    dash: { name: "DASH", color: "#ffb84d", seconds: P.dashSeconds },
    magnet: { name: "MAGNET", color: "#4fd1ff", seconds: P.magnetSeconds },
    slow: { name: "SLOW-MO", color: "#b48cff", seconds: P.slowSeconds },
    nova: { name: "NOVA", color: "#ffffff", seconds: 0 },
    radar: { name: "RADAR", color: "#4fe0c5", seconds: P.radarSeconds, zones: ["deep"] },
    mystery: { name: "MYSTERY BOX", color: "#ffd84d", seconds: 0 },
  };
  const WEIGHTS = { dash: 1, magnet: 1, slow: 1, nova: 0.6, radar: 1.2, mystery: 0.8 };

  // Types that may spawn in a zone, leaving out any already on screen
  function allowedTypes(zoneId, onField) {
    return Object.keys(TYPES).filter(t => (!TYPES[t].zones || TYPES[t].zones.includes(zoneId)) && !(onField || []).includes(t));
  }
  function pickType(types, rnd) {
    const total = types.reduce((s, t) => s + WEIGHTS[t], 0);
    let r = (rnd == null ? Math.random() : rnd) * total;
    for (const t of types) { r -= WEIGHTS[t]; if (r <= 0) return t; }
    return types[types.length - 1];
  }

  // ---------- Icon art (used for the 3D pickups and the HUD) ----------
  // disk: true for the HUD badge (dark disk and ring); false for the symbol floating inside a bubble
  // Power-up icons, sticker style like other games' power-ups: a bold solid glyph with a thick dark
  // outline, filling most of the bubble so its shape reads from far away.
  // disk: the small HUD version (coloured glyph on a dark disk).
  function iconCanvas(type, disk) {
    const S = 128, c = document.createElement("canvas");
    c.width = c.height = S;
    const g = c.getContext("2d"), col = TYPES[type].color;
    const INK = "#0d1020", FILL = disk ? col : "#ffffff";
    if (disk) {
      const glow = g.createRadialGradient(64, 64, 30, 64, 64, 64);
      glow.addColorStop(0, col); glow.addColorStop(1, "rgba(0,0,0,0)");
      g.globalAlpha = 0.45; g.fillStyle = glow; g.fillRect(0, 0, S, S); g.globalAlpha = 1;
      g.fillStyle = "#0b1020"; g.beginPath(); g.arc(64, 64, 46, 0, Math.PI * 2); g.fill();
      g.lineWidth = 6; g.strokeStyle = col; g.stroke();
      g.translate(64, 64); g.scale(0.62, 0.62); g.translate(-64, -64);   // glyph fits inside the disk
    }
    g.lineCap = "round"; g.lineJoin = "round";
    // Filled shape: dark outline first, then the fill
    const solid = path => { path(); if (!disk) { g.lineWidth = 12; g.strokeStyle = INK; g.stroke(); } g.fillStyle = FILL; path(); g.fill(); };
    // Thick line: dark outline first, then the line
    const line = (path, w) => { if (!disk) { path(); g.lineWidth = w + 12; g.strokeStyle = INK; g.stroke(); } path(); g.lineWidth = w; g.strokeStyle = FILL; g.stroke(); };
    const poly = pts => () => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); };
    if (type === "dash") {   // lightning bolt
      solid(poly([[78, 12], [32, 72], [60, 72], [46, 116], [98, 50], [70, 50], [88, 12]]));
    } else if (type === "magnet") {   // horseshoe magnet with silver tips
      line(() => { g.beginPath(); g.moveTo(36, 26); g.lineTo(36, 64); g.arc(64, 64, 28, Math.PI, 0, true); g.lineTo(92, 26); }, 22);
      const tip = x => () => { g.beginPath(); g.rect(x - 13, 16, 26, 20); };
      [36, 92].forEach(x => { if (!disk) { tip(x)(); g.lineWidth = 8; g.strokeStyle = INK; g.stroke(); } g.fillStyle = disk ? "#ffffff" : "#c9d6e6"; tip(x)(); g.fill(); });
    } else if (type === "slow") {   // hourglass with sand
      line(() => { g.beginPath(); g.moveTo(30, 18); g.lineTo(98, 18); g.moveTo(30, 110); g.lineTo(98, 110); }, 10);
      solid(() => { g.beginPath(); g.moveTo(38, 22); g.lineTo(90, 22); g.lineTo(68, 64); g.lineTo(90, 106); g.lineTo(38, 106); g.lineTo(60, 64); g.closePath(); });
      g.fillStyle = disk ? "#ffffff" : col;
      g.beginPath(); g.moveTo(44, 102); g.lineTo(84, 102); g.lineTo(64, 80); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(52, 32); g.lineTo(76, 32); g.lineTo(64, 50); g.closePath(); g.fill();
    } else if (type === "nova") {   // starburst
      solid(() => { g.beginPath(); for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2 - Math.PI / 2, r = i % 2 ? 20 : 52; g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); } g.closePath(); });
      g.fillStyle = disk ? "#ffffff" : col; g.beginPath(); g.arc(64, 64, 11, 0, Math.PI * 2); g.fill();
    } else if (type === "radar") {   // radar screen with a sweep
      line(() => { g.beginPath(); g.arc(64, 64, 44, 0, Math.PI * 2); }, 10);
      line(() => { g.beginPath(); g.arc(64, 64, 22, 0, Math.PI * 2); }, 7);
      solid(() => { g.beginPath(); g.moveTo(64, 64); g.arc(64, 64, 42, -Math.PI / 2, -Math.PI / 8); g.closePath(); });
      g.fillStyle = disk ? "#ffffff" : col; g.beginPath(); g.arc(88, 84, 6, 0, Math.PI * 2); g.fill();
    } else if (type === "mystery") {   // bold question mark
      g.font = "900 104px 'Arial Black', Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      if (!disk) { g.lineWidth = 14; g.strokeStyle = INK; g.strokeText("?", 64, 70); }
      g.fillStyle = FILL; g.fillText("?", 64, 70);
    }
    return c;
  }

  // Water bubble tinted in the power-up's colour, in two layers: the body (behind the icon) and the
  // shine (in front of it). The colour alone tells you which power-up it is from far away.
  function bubbleCanvas(front, color) {
    const S = 256, c = document.createElement("canvas");
    c.width = c.height = S;
    const g = c.getContext("2d"), r = 118, col = color || "#78c8ff";
    const rgba = a => { const n = parseInt(col.slice(1), 16); return "rgba(" + (n >> 16) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a + ")"; };
    if (!front) {
      const body = g.createRadialGradient(110, 100, 10, 128, 128, r);
      body.addColorStop(0, rgba(0.28)); body.addColorStop(0.65, rgba(0.42)); body.addColorStop(0.9, rgba(0.7)); body.addColorStop(1, rgba(0.15));
      g.fillStyle = body; g.beginPath(); g.arc(128, 128, r, 0, Math.PI * 2); g.fill();
      g.lineWidth = 9; g.strokeStyle = rgba(0.95); g.beginPath(); g.arc(128, 128, r - 5, 0, Math.PI * 2); g.stroke();
      g.lineWidth = 3; g.strokeStyle = "rgba(255,255,255,0.7)"; g.beginPath(); g.arc(128, 128, r - 11, 0, Math.PI * 2); g.stroke();
      return c;
    }
    // Glassy highlights
    g.fillStyle = "rgba(255,255,255,0.8)";
    g.beginPath(); g.ellipse(86, 70, 32, 15, -0.7, 0, Math.PI * 2); g.fill();
    g.fillStyle = "rgba(255,255,255,0.55)";
    g.beginPath(); g.arc(180, 186, 9, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "rgba(255,255,255,0.5)"; g.lineWidth = 6;
    g.beginPath(); g.arc(128, 128, r - 20, 2.25, 2.95); g.stroke();
    return c;
  }

  // Stardust: a chunky golden star (four long points, four short) with a white-hot centre and a wide
  // halo. Drawn with additive blending in the game, so it glows against dark space and reads from afar.
  function stardustCanvas() {
    const S = 128, c = document.createElement("canvas");
    c.width = c.height = S;
    const g = c.getContext("2d"), m = S / 2;
    const halo = g.createRadialGradient(m, m, 0, m, m, m);
    halo.addColorStop(0, "rgba(255,246,214,1)"); halo.addColorStop(0.18, "rgba(255,214,110,0.85)");
    halo.addColorStop(0.45, "rgba(255,180,60,0.32)"); halo.addColorStop(1, "rgba(255,160,40,0)");
    g.fillStyle = halo; g.fillRect(0, 0, S, S);
    const star = (outer, inner, points, rot) => {
      g.beginPath();
      for (let i = 0; i < points * 2; i++) {
        const r = i % 2 ? inner : outer, a = rot + (i * Math.PI) / points;
        g.lineTo(m + Math.cos(a) * r, m + Math.sin(a) * r);
      }
      g.closePath();
    };
    const body = g.createRadialGradient(m, m, 0, m, m, 50);
    body.addColorStop(0, "#ffffff"); body.addColorStop(0.35, "#fff1b0"); body.addColorStop(1, "#ffc23a");
    g.fillStyle = body;
    star(30, 10, 4, Math.PI / 4); g.fill();          // short diagonal points
    star(52, 12, 4, -Math.PI / 2); g.fill();         // long main points
    g.fillStyle = "#ffffff"; g.beginPath(); g.arc(m, m, 9, 0, Math.PI * 2); g.fill();
    return c;
  }

  // Golden Horn: the rare prize. A chunky ridged horn with a thick outline and a shine.
  function hornCanvas() {
    const S = 128, c = document.createElement("canvas");
    c.width = c.height = S;
    const g = c.getContext("2d");
    const glow = g.createRadialGradient(64, 64, 10, 64, 64, 64);
    glow.addColorStop(0, "rgba(255,215,90,0.75)"); glow.addColorStop(1, "rgba(255,190,60,0)");
    g.fillStyle = glow; g.fillRect(0, 0, S, S);
    g.lineJoin = "round"; g.lineCap = "round";
    const horn = () => { g.beginPath(); g.moveTo(26, 110); g.quadraticCurveTo(18, 44, 104, 12); g.quadraticCurveTo(64, 50, 78, 110); g.quadraticCurveTo(52, 118, 26, 110); g.closePath(); };
    horn(); g.lineWidth = 11; g.strokeStyle = "#3a2203"; g.stroke();
    const grad = g.createLinearGradient(26, 110, 104, 12);
    grad.addColorStop(0, "#b8730f"); grad.addColorStop(0.45, "#ffcf3d"); grad.addColorStop(1, "#fff4c2");
    horn(); g.fillStyle = grad; g.fill();
    // Ridges around the horn
    g.save(); horn(); g.clip();
    g.strokeStyle = "rgba(120,70,5,0.55)"; g.lineWidth = 5;
    [[32, 86, 74, 92], [36, 62, 76, 70], [48, 40, 84, 48]].forEach(([x1, y1, x2, y2]) => { g.beginPath(); g.moveTo(x1, y1); g.quadraticCurveTo((x1 + x2) / 2, y1 + 14, x2, y2); g.stroke(); });
    g.restore();
    // Shine
    g.strokeStyle = "rgba(255,255,255,0.85)"; g.lineWidth = 6;
    g.beginPath(); g.moveTo(36, 96); g.quadraticCurveTo(32, 52, 82, 26); g.stroke();
    return c;
  }

  // Soft round glow, tinted per power-up so each one shows up from far away
  function glowCanvas() {
    const S = 128, c = document.createElement("canvas");
    c.width = c.height = S;
    const g = c.getContext("2d"), gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    gr.addColorStop(0, "rgba(255,255,255,0.9)"); gr.addColorStop(0.35, "rgba(255,255,255,0.45)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
    return c;
  }

  const sfx = name => { if (root.SkimAudio) root.SkimAudio.play(name); };

  // ---------- Pickup drawing ----------
  // What happens to pickups (where they spawn, what you collect, lives, power-up timers) is decided by the run's
  // simulation (js/sim.js); this draws it: sprites, bubble pops, sparkles, the HUD and the pop-up text.
  // api: { sparkle(pos, colorHex) }
  function create(scene, api) {
    const tex = c => new THREE.CanvasTexture(c);
    const symbols = {}, iconUrls = {};
    Object.keys(TYPES).forEach(t => { symbols[t] = tex(iconCanvas(t, false)); iconUrls[t] = iconCanvas(t, true).toDataURL(); });
    const bubbleBacks = {}; Object.keys(TYPES).forEach(t => { bubbleBacks[t] = tex(bubbleCanvas(false, TYPES[t].color)); });
    const bubbleFront = tex(bubbleCanvas(true)), glowTex = tex(glowCanvas());
    const BUBBLE = 3.0, SYMBOL = 2.45, HORN_SIZE = 2.9;
    const DUST_SIZE = 1.5;   // Stardust sprite size up close (it is drawn larger further away, see animate)
    let pops = [];
    const dustTex = tex(stardustCanvas()), hornTex = tex(hornCanvas());
    const views = new Map();   // simulation item id -> { sprite, parts, phase, size }
    let bankStart = 0;

    // HUD
    const $ = id => document.getElementById(id);
    const hud = { dust: $("dustCount"), bar: $("dustBar"), lives: $("livesCount"), power: $("powerBar"), pop: $("pickupPop"), flash: $("flash") };
    const powerEls = {};
    let popTimer = 0;
    function popup(text, color) {
      hud.pop.textContent = text;
      hud.pop.style.color = color || "#fff";
      hud.pop.style.opacity = 1;
      popTimer = 1.1;
    }

    const spriteOf = (map, size, glow) => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false,
        blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending }));
      sp.scale.set(size, size, 1);
      return sp;
    };

    function addView(item) {
      let sprite, parts = null;
      if (item.kind === "power") {
        // Power-ups float inside a water bubble: body behind, symbol in the middle, shine in front
        sprite = new THREE.Group();
        parts = { glow: spriteOf(glowTex, BUBBLE * 2.4, true), back: spriteOf(bubbleBacks[item.type], BUBBLE), icon: spriteOf(symbols[item.type], SYMBOL), front: spriteOf(bubbleFront, BUBBLE) };
        parts.glow.material.color.set(TYPES[item.type].color);
        parts.glow.position.z = -0.1; parts.back.position.z = -0.05; parts.front.position.z = 0.05;
        sprite.add(parts.glow, parts.back, parts.icon, parts.front);
      } else {
        sprite = spriteOf(item.kind === "horn" ? hornTex : dustTex, item.kind === "horn" ? HORN_SIZE : DUST_SIZE, item.kind !== "horn");
      }
      sprite.position.set(item.x, item.y, item.z);
      scene.add(sprite);
      views.set(item.id, { sprite, parts, phase: Math.random() * 6, size: item.kind === "horn" ? HORN_SIZE : DUST_SIZE });
    }
    function removeView(id) {
      const v = views.get(id);
      if (!v) return;
      scene.remove(v.sprite);
      v.sprite.traverse(o => { if (o.material) o.material.dispose(); });
      views.delete(id);
    }

    // Events from the simulation (see js/sim.js)
    function onEvent(e) {
      if (e.type === "item") addView(e.item);
      else if (e.type === "despawn" && e.item) removeView(e.item.id);
      else if (e.type === "collect") {
        const item = e.item, v = views.get(item.id), pos = v ? v.sprite.position.clone() : new THREE.Vector3(item.x, item.y, item.z);
        if (item.kind === "stardust") { sfx("stardust"); api.sparkle(pos, 0xffd27a); }
        else if (item.kind === "horn") { sfx("horn"); popup("GOLDEN HORN +" + P.hornStardust, "#ffd45a"); api.sparkle(pos, 0xffd45a); }
        else {
          sfx("bubble");
          // The bubble pops: an expanding ring plus a splash of droplets
          const ring = spriteOf(bubbleBacks[item.type], BUBBLE);
          ring.position.copy(pos);
          scene.add(ring);
          pops.push({ ring, life: 0.3 });
          api.sparkle(pos, 0xbfe8ff);
          api.sparkle(pos, parseInt(TYPES[item.type].color.slice(1), 16));
        }
        removeView(item.id);
      } else if (e.type === "power") {
        const label = (e.fromMystery ? "MYSTERY: " : "") + TYPES[e.power].name;
        if (e.fromMystery) { sfx("mystery"); setTimeout(() => sfx(e.power), 260); } else sfx(e.power);
        popup(label + (e.extending ? " +" + TYPES[e.power].seconds + "s" : ""), TYPES[e.power].color);
      } else if (e.type === "life") { popup("EXTRA LIFE", "#6ee7a8"); sfx("life"); }
      else if (e.type === "lifeUsed") { sfx("lifeUsed"); popup(e.fromBank ? "STREAK LIFE USED" : "LIFE USED", e.fromBank ? "#ff9a5a" : "#6ee7a8"); }
    }

    function reset() {
      [...views.keys()].forEach(removeView);
      pops.forEach(pp => { scene.remove(pp.ring); pp.ring.material.dispose(); });
      pops = [];
      popTimer = 0; hud.pop.style.opacity = 0;
      lastHud = "";
      updateHud(null);
    }

    let lastHud = "";
    function updateHud(st) {
      const meter = st ? st.meter : 0, lives = st ? st.lives : 0, bank = st ? st.bankLives : bankStart;
      const key = meter + "|" + lives + "|" + bank;
      if (key !== lastHud) {
        lastHud = key;
        hud.dust.textContent = (lives >= P.maxLives ? "MAX" : meter + "/" + P.stardustPerLife);
        hud.bar.style.width = (Math.min(1, meter / P.stardustPerLife) * 100) + "%";
        hud.lives.innerHTML = lives + (bank > 0 ? ' <span class="bank" title="Streak lives">+' + bank + "</span>" : "");
      }
      // Active power-up icons with countdown rings
      ["dash", "magnet", "slow", "radar"].forEach(t => {
        const left = st ? st.active[t] || 0 : 0;
        let el = powerEls[t];
        if (left > 0) {
          if (!el) {
            el = powerEls[t] = document.createElement("div");
            el.className = "pw";
            el.innerHTML = '<img alt=""><span></span>';
            el.querySelector("img").src = iconUrls[t];
            hud.power.appendChild(el);
          }
          const pct = Math.max(0, Math.min(1, left / (st.activeMax[t] || 1))) * 100;
          el.style.background = "conic-gradient(" + TYPES[t].color + " " + pct + "%, rgba(255,255,255,0.12) 0)";
          el.querySelector("span").textContent = Math.ceil(left) + "s";
        } else if (el) {
          el.remove();
          delete powerEls[t];
        }
      });
    }

    // Keep every pickup moving: bubbles wobble and bob with the symbol swaying inside, Stardust spins and twinkles,
    // Golden Horns sway and pulse (looks only: the simulation decides what touches the rocket)
    function animate(item, v, now) {
      const t = now + v.phase, s = v.sprite;
      if (item.kind === "power") {
        if (!item.homing) s.position.y += Math.sin(t * 2.2) * 0.25;
        const w = Math.sin(t * 4.5) * 0.07, w2 = Math.sin(t * 3.1) * 0.04;
        v.parts.back.scale.set(BUBBLE * (1 + w + w2), BUBBLE * (1 - w + w2), 1);
        v.parts.front.scale.set(BUBBLE * (1 + w + w2), BUBBLE * (1 - w + w2), 1);
        v.parts.icon.material.rotation = Math.sin(t * 1.7) * 0.35;
        v.parts.icon.position.set(Math.sin(t * 1.3) * 0.12, Math.sin(t * 2.6) * 0.1, 0);
        const pulse = SYMBOL * (1 + Math.sin(t * 5) * 0.05);
        v.parts.icon.scale.set(pulse, pulse, 1);
        v.parts.glow.material.opacity = 0.8 + Math.sin(t * 3.2) * 0.2;
        if (!item.homing) s.scale.setScalar(1 + Math.min(4, Math.max(0, -s.position.z) / 60));
      } else if (item.kind === "horn") {
        if (!item.homing) s.position.y += Math.sin(t * 2.2) * 0.2;
        const pulse = v.size * (1 + Math.sin(t * 4) * 0.06);
        s.scale.set(pulse * (0.3 + 0.7 * Math.abs(Math.cos(t * 2.2))), pulse, 1);
      } else {
        const far = 1 + Math.min(3, Math.max(0, -s.position.z) / 100);
        const k = v.size * far * (1 + Math.sin(t * 5) * 0.1);
        s.scale.set(k * (0.55 + 0.45 * Math.abs(Math.cos(t * 3))), k, 1);
      }
    }

    // Every frame: place each sprite between its last two simulated spots (alpha), animate, fade what's passed
    function frame(dt, st, alpha, speed) {
      const now = performance.now() / 1000;
      if (st) for (const item of st.items) {
        const v = views.get(item.id);
        if (!v) continue;
        const s = v.sprite.position;
        s.set(item.px + (item.x - item.px) * alpha, item.py + (item.y - item.py) * alpha, item.pz + (item.z - item.pz) * alpha);
        animate(item, v, now);
        if (!item.homing) {
          const fade = s.z > 0 ? Math.max(0, 1 - s.z / 4) : 1;
          if (fade < 1 || v.faded) {
            v.faded = true;
            v.sprite.traverse(o => { if (o.material) o.material.opacity = Math.min(o.material.opacity, fade); });
          }
        }
      }
      pops = pops.filter(pp => {
        pp.life -= dt;
        const k = 1 - Math.max(0, pp.life) / 0.3;
        pp.ring.scale.setScalar(BUBBLE * (1 + k * 0.9));
        pp.ring.material.opacity = 1 - k;
        pp.ring.position.z += speed * dt;
        if (pp.life <= 0) { scene.remove(pp.ring); pp.ring.material.dispose(); return false; }
        return true;
      });
      if (popTimer > 0) { popTimer -= dt; hud.pop.style.opacity = Math.max(0, Math.min(1, popTimer / 0.4)).toFixed(2); }
      updateHud(st);
    }

    return {
      onEvent, frame, reset,
      bank: () => bankStart,
      // Streak lives available for the next run
      setBank(n) { bankStart = Math.max(0, Math.floor(n) || 0); lastHud = ""; updateHud(null); },
      _debug: { views: () => views },
    };
  }

  root.SkimPickups = { create, TYPES, allowedTypes, pickType, icons: { iconCanvas, bubbleCanvas, stardustCanvas, hornCanvas } };
})(window);
