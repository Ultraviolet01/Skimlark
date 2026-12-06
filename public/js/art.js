/*
 * Pilot artwork, drawn onto 256x256 canvases that the game uses as textures.
 *
 * Three pilots in one hand-drawn style (cream faces, pink cheeks, thick outlines, light paper grain):
 *   ROOKIE  the steady one    amber cap, teal tracksuit
 *   BLASTER the power pilot   red helmet with a lightning bolt, glowing red visor
 *   ACE     the speedster     leather aviator cap with goggles, blue flight suit
 * Each pilot has three views: front (menus), side (home screen hero) and back (in flight).
 */
(function (root) {
  const SIZE = 256;

  function newCanvas() {
    const c = document.createElement("canvas");
    c.width = c.height = SIZE;
    return c;
  }

  // taglines and colours show on the home screen; every pilot flies exactly the same
  const PILOTS = [
    { id: "rookie", name: "ROOKIE", tagline: "The steady one", shell: "#ff9a3c" },
    { id: "blaster", name: "BLASTER", tagline: "The power pilot", shell: "#ff4d5e" },
    { id: "ace", name: "ACE", tagline: "The speedster", shell: "#3fd0c9" },
  ];

  // Rookie: cream face, pink cheeks, big glossy eyes, amber cap and teal tracksuit, thick outlines.
  // Transparent background so it sits in the rocket seat.
  function rookieCanvas() {
    const c = newCanvas(), g = c.getContext("2d");
    const INK = "#151515", OUT = 6;
    g.lineJoin = "round"; g.lineCap = "round";
    const shape = (fill, draw) => { g.beginPath(); draw(); g.fillStyle = fill; g.fill(); g.lineWidth = OUT; g.strokeStyle = INK; g.stroke(); };

    // Tracksuit (shoulders sit down into the rocket seat)
    shape("#22a597", () => {
      g.moveTo(26, 256); g.quadraticCurveTo(34, 206, 84, 196); g.lineTo(172, 196);
      g.quadraticCurveTo(222, 206, 230, 256); g.closePath();
    });
    g.strokeStyle = "#f4f4f4"; g.lineWidth = 5;
    [[70, 204, 44, 256], [82, 202, 58, 256], [186, 204, 212, 256], [174, 202, 198, 256]].forEach(([a, b, x, y]) => { g.beginPath(); g.moveTo(a, b); g.lineTo(x, y); g.stroke(); });
    g.strokeStyle = INK; g.lineWidth = 4;
    g.beginPath(); g.moveTo(128, 204); g.lineTo(128, 256); g.stroke();
    g.strokeStyle = "#f4f4f4"; g.lineWidth = 2;
    g.beginPath(); g.moveTo(132, 206); g.lineTo(132, 256); g.stroke();
    // Collar
    shape("#1b8c80", () => { g.moveTo(96, 194); g.lineTo(128, 214); g.lineTo(160, 194); g.lineTo(150, 186); g.lineTo(106, 186); g.closePath(); });

    // Head
    shape("#f3e7cf", () => { g.ellipse(128, 150, 84, 66, 0, 0, Math.PI * 2); });
    // Cheeks and nose
    g.fillStyle = "#e2547e";
    g.beginPath(); g.arc(78, 172, 17, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(190, 166, 13, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.moveTo(144, 152); g.quadraticCurveTo(160, 150, 156, 162); g.quadraticCurveTo(148, 168, 144, 152); g.fill();
    // Big glossy eyes, glancing to the side
    const eye = (x, y, rx, ry, pr) => {
      shape("#ffffff", () => { g.ellipse(x, y, rx, ry, -0.12, 0, Math.PI * 2); });
      g.fillStyle = INK; g.beginPath(); g.arc(x + rx * 0.28, y + 1, pr, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#ffffff";
      g.beginPath(); g.arc(x + rx * 0.42, y - pr * 0.4, pr * 0.34, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(x + rx * 0.1, y + pr * 0.45, pr * 0.16, 0, Math.PI * 2); g.fill();
    };
    eye(102, 144, 25, 19, 15);
    eye(178, 140, 16, 14, 10);
    // Mouth
    g.strokeStyle = INK; g.lineWidth = 5;
    g.beginPath(); g.moveTo(148, 190); g.lineTo(166, 186); g.stroke();

    // Cap: dome, panel seam and a brim angled to the right
    shape("#ff9a3c", () => { g.moveTo(46, 116); g.quadraticCurveTo(50, 26, 130, 20); g.quadraticCurveTo(206, 22, 210, 96); g.quadraticCurveTo(130, 90, 46, 116); g.closePath(); });
    g.strokeStyle = "rgba(21,21,21,0.55)"; g.lineWidth = 3;
    g.beginPath(); g.moveTo(128, 22); g.quadraticCurveTo(104, 60, 98, 100); g.stroke();
    shape("#d9681c", () => { g.moveTo(104, 98); g.quadraticCurveTo(186, 82, 242, 106); g.quadraticCurveTo(206, 122, 108, 114); g.closePath(); });
    g.strokeStyle = "rgba(255,255,255,0.35)"; g.lineWidth = 2;
    g.beginPath(); g.moveTo(124, 102); g.quadraticCurveTo(186, 92, 228, 106); g.stroke();
    // ROOKIE badge on the cap front
    g.save();
    g.translate(118, 62); g.rotate(-0.1);
    g.beginPath(); g.roundRect ? g.roundRect(-42, -14, 84, 28, 8) : g.rect(-42, -14, 84, 28);
    g.fillStyle = "#ffffff"; g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
    g.fillStyle = "#1b8c80"; g.font = "bold 17px Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText("ROOKIE", 0, 1);
    g.restore();

    // Light grain over the drawing only, like printed paper
    g.globalCompositeOperation = "source-atop";
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = Math.random() < 0.5 ? "rgba(255,255,255,0.09)" : "rgba(0,0,0,0.06)";
      g.fillRect(Math.random() * 256, Math.random() * 256, 1.5, 1.5);
    }
    g.globalCompositeOperation = "source-over";
    return c;
  }

  // Shared helpers for the Rookie views
  function rookiePen(g) {
    const INK = "#151515";
    g.lineJoin = "round"; g.lineCap = "round";
    return {
      INK,
      shape(fill, draw) { g.beginPath(); draw(); g.fillStyle = fill; g.fill(); g.lineWidth = 6; g.strokeStyle = INK; g.stroke(); },
      grain() {
        g.globalCompositeOperation = "source-atop";
        for (let i = 0; i < 2600; i++) {
          g.fillStyle = Math.random() < 0.5 ? "rgba(255,255,255,0.09)" : "rgba(0,0,0,0.06)";
          g.fillRect(Math.random() * 256, Math.random() * 256, 1.5, 1.5);
        }
        g.globalCompositeOperation = "source-over";
      },
    };
  }

  // Rookie from behind, turned a little to the left: used on the home screen, where the rocket points
  // away into the screen and up-left. The cap brim pokes out on the left and one cheek and eye just show.
  function rookieThreeQuarterCanvas() {
    const c = newCanvas(), g = c.getContext("2d"), pen = rookiePen(g), INK = pen.INK;
    // Tracksuit back
    pen.shape("#22a597", () => { g.moveTo(26, 256); g.quadraticCurveTo(34, 206, 84, 196); g.lineTo(176, 196); g.quadraticCurveTo(226, 206, 232, 256); g.closePath(); });
    g.strokeStyle = "#f4f4f4"; g.lineWidth = 5;
    [[70, 204, 44, 256], [82, 202, 58, 256], [190, 204, 216, 256], [178, 202, 202, 256]].forEach(([a, b, x, y]) => { g.beginPath(); g.moveTo(a, b); g.lineTo(x, y); g.stroke(); });
    pen.shape("#1b8c80", () => { g.moveTo(92, 194); g.lineTo(162, 194); g.lineTo(158, 206); g.lineTo(96, 206); g.closePath(); });
    g.fillStyle = "#f4f4f4"; g.font = "bold 20px Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText("ROOKIE", 138, 232);
    // Head, with the left cheek and the edge of the left eye just in view
    pen.shape("#f3e7cf", () => { g.ellipse(130, 150, 84, 66, 0, 0, Math.PI * 2); });
    g.save();
    g.beginPath(); g.ellipse(130, 150, 81, 63, 0, 0, Math.PI * 2); g.clip();
    g.fillStyle = "#e2547e"; g.beginPath(); g.arc(56, 178, 16, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#ffffff"; g.beginPath(); g.ellipse(52, 144, 14, 16, 0, 0, Math.PI * 2); g.fill();
    g.lineWidth = 5; g.strokeStyle = INK; g.stroke();
    g.fillStyle = INK; g.beginPath(); g.arc(46, 145, 10, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#ffffff"; g.beginPath(); g.arc(44, 140, 3.5, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#e2547e"; g.beginPath(); g.arc(206, 178, 9, 0, Math.PI * 2); g.fill();
    g.restore();
    // Brim on the far side, pointing up and to the left (drawn first so the dome overlaps it)
    pen.shape("#d9681c", () => { g.moveTo(70, 100); g.quadraticCurveTo(26, 84, 2, 96); g.quadraticCurveTo(18, 116, 66, 120); g.closePath(); });
    // Cap dome from behind-left, seams, snapback opening and strap
    pen.shape("#ff9a3c", () => { g.moveTo(44, 128); g.quadraticCurveTo(44, 22, 124, 18); g.quadraticCurveTo(212, 20, 216, 130); g.quadraticCurveTo(130, 112, 44, 128); g.closePath(); });
    g.strokeStyle = "rgba(21,21,21,0.55)"; g.lineWidth = 3;
    [[96, 122], [196, 124]].forEach(([x, y]) => { g.beginPath(); g.moveTo(124, 22); g.quadraticCurveTo((124 + x) / 2 + 6, 60, x, y); g.stroke(); });
    pen.shape("#f3e7cf", () => { g.moveTo(124, 126); g.quadraticCurveTo(124, 94, 150, 92); g.quadraticCurveTo(176, 94, 176, 126); g.closePath(); });
    pen.shape("#d9681c", () => { g.rect(118, 112, 64, 10); });
    g.fillStyle = INK;
    [132, 144, 156, 168].forEach(x => { g.beginPath(); g.arc(x, 117, 1.8, 0, Math.PI * 2); g.fill(); });
    pen.shape("#d9681c", () => { g.arc(124, 20, 7, 0, Math.PI * 2); });
    pen.grain();
    return c;
  }

  // Rookie from behind, looking where the rocket is flying
  function rookieBackCanvas() {
    const c = newCanvas(), g = c.getContext("2d"), pen = rookiePen(g), INK = pen.INK;
    // Tracksuit back with ROOKIE across the shoulders
    pen.shape("#22a597", () => { g.moveTo(26, 256); g.quadraticCurveTo(34, 206, 84, 196); g.lineTo(172, 196); g.quadraticCurveTo(222, 206, 230, 256); g.closePath(); });
    g.strokeStyle = "#f4f4f4"; g.lineWidth = 5;
    [[70, 204, 44, 256], [82, 202, 58, 256], [186, 204, 212, 256], [174, 202, 198, 256]].forEach(([a, b, x, y]) => { g.beginPath(); g.moveTo(a, b); g.lineTo(x, y); g.stroke(); });
    pen.shape("#1b8c80", () => { g.moveTo(96, 194); g.lineTo(160, 194); g.lineTo(156, 206); g.lineTo(100, 206); g.closePath(); });
    g.fillStyle = "#f4f4f4"; g.font = "bold 20px Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText("ROOKIE", 128, 232);
    // Back of the head, cheeks just peeking out at the sides
    pen.shape("#f3e7cf", () => { g.ellipse(128, 150, 84, 66, 0, 0, Math.PI * 2); });
    g.save();
    g.beginPath(); g.ellipse(128, 150, 81, 63, 0, 0, Math.PI * 2); g.clip();
    g.fillStyle = "#e2547e";
    g.beginPath(); g.arc(48, 176, 12, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(208, 176, 12, 0, Math.PI * 2); g.fill();
    g.restore();
    // Cap from behind: dome, seams to the top button, snapback opening and strap
    pen.shape("#ff9a3c", () => { g.moveTo(44, 130); g.quadraticCurveTo(46, 22, 128, 18); g.quadraticCurveTo(210, 22, 212, 130); g.quadraticCurveTo(128, 112, 44, 130); g.closePath(); });
    g.strokeStyle = "rgba(21,21,21,0.55)"; g.lineWidth = 3;
    [[78, 122], [178, 122]].forEach(([x, y]) => { g.beginPath(); g.moveTo(128, 22); g.quadraticCurveTo((128 + x) / 2, 60, x, y); g.stroke(); });
    pen.shape("#f3e7cf", () => { g.moveTo(100, 126); g.quadraticCurveTo(100, 94, 128, 92); g.quadraticCurveTo(156, 94, 156, 126); g.closePath(); });
    pen.shape("#d9681c", () => { g.rect(94, 112, 68, 10); });
    g.fillStyle = INK;
    [108, 120, 132, 144].forEach(x => { g.beginPath(); g.arc(x, 117, 1.8, 0, Math.PI * 2); g.fill(); });
    pen.shape("#d9681c", () => { g.arc(128, 20, 7, 0, Math.PI * 2); });
    pen.grain();
    return c;
  }


  // ---------- Shared bits for the new pilots ----------
  const SUIT_PATH = g => { g.moveTo(26, 256); g.quadraticCurveTo(34, 206, 84, 196); g.lineTo(172, 196); g.quadraticCurveTo(222, 206, 230, 256); g.closePath(); };
  function eyeAt(g, pen, x, y, rx, ry, pr) {
    pen.shape("#ffffff", () => { g.ellipse(x, y, rx, ry, -0.12, 0, Math.PI * 2); });
    g.fillStyle = pen.INK; g.beginPath(); g.arc(x + rx * 0.28, y + 1, pr, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#ffffff"; g.beginPath(); g.arc(x + rx * 0.42, y - pr * 0.4, pr * 0.34, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(x + rx * 0.1, y + pr * 0.45, pr * 0.16, 0, Math.PI * 2); g.fill();
  }
  const cheeks = (g, y = 178) => { g.fillStyle = "#e2547e"; g.beginPath(); g.arc(78, y, 16, 0, Math.PI * 2); g.fill(); g.beginPath(); g.arc(180, y - 3, 13, 0, Math.PI * 2); g.fill(); };
  function stripes(g, col, pairs) { g.strokeStyle = col; g.lineWidth = 5; pairs.forEach(([a, b, x, y]) => { g.beginPath(); g.moveTo(a, b); g.lineTo(x, y); g.stroke(); }); }
  function label(g, text, x, y, col = "#f4f4f4") { g.fillStyle = col; g.font = "bold 20px Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, x, y, 90); }

  // ---------- BLASTER: red helmet, white stripe with a bolt, dark visor with glowing red eyes ----------
  function blasterCanvas(view) {
    const c = newCanvas(), g = c.getContext("2d"), pen = rookiePen(g), INK = pen.INK, back = view !== "front";
    pen.shape("#262a3e", () => SUIT_PATH(g));
    stripes(g, "#e23b4a", [[70, 204, 44, 256], [82, 202, 58, 256], [186, 204, 212, 256], [174, 202, 198, 256]]);
    pen.shape("#1d2033", () => { g.moveTo(96, 194); g.lineTo(128, back ? 206 : 214); g.lineTo(160, 194); g.lineTo(150, 186); g.lineTo(106, 186); g.closePath(); });
    if (back) label(g, "BLASTER", 128, 232);
    if (!back) { pen.shape("#f3e7cf", () => { g.ellipse(128, 152, 80, 62, 0, 0, Math.PI * 2); }); cheeks(g, 180); g.strokeStyle = INK; g.lineWidth = 5; g.beginPath(); g.moveTo(112, 192); g.quadraticCurveTo(128, 202, 144, 190); g.stroke(); }
    // ear cups
    [40, 216].forEach(x => { pen.shape("#cfd3da", () => { g.arc(x, 144, 18, 0, Math.PI * 2); }); pen.shape("#e23b4a", () => { g.arc(x, 144, 8, 0, Math.PI * 2); }); });
    // helmet dome
    pen.shape("#d62f3d", () => { g.moveTo(42, back ? 190 : 140); g.quadraticCurveTo(42, 22, 128, 18); g.quadraticCurveTo(214, 22, 214, back ? 190 : 140); g.quadraticCurveTo(128, back ? 214 : 126, 42, back ? 190 : 140); g.closePath(); });
    g.fillStyle = "rgba(255,255,255,0.28)"; g.beginPath(); g.ellipse(86, 66, 24, 10, -0.6, 0, Math.PI * 2); g.fill();
    pen.shape("#f4f4f4", () => { g.moveTo(112, 20); g.lineTo(144, 20); g.lineTo(146, back ? 200 : 128); g.lineTo(110, back ? 200 : 128); g.closePath(); });
    pen.shape("#ffd24d", () => { g.moveTo(132, 38); g.lineTo(112, 80); g.lineTo(127, 80); g.lineTo(118, 112); g.lineTo(146, 70); g.lineTo(130, 70); g.closePath(); });
    if (!back) {
      pen.shape("#1a1624", () => { g.ellipse(128, 146, 84, 30, 0, 0, Math.PI * 2); });
      [[98, 146], [158, 146]].forEach(([x, y]) => {
        g.fillStyle = "#ff3344"; g.beginPath(); g.ellipse(x, y, 17, 12, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = "#ffb3b8"; g.beginPath(); g.ellipse(x - 2, y - 2, 8, 5, 0, 0, Math.PI * 2); g.fill();
      });
    }
    pen.grain();
    return c;
  }

  // ---------- ACE: leather aviator cap with goggles, blue flight suit with a white sash ----------
  function aceCanvas(view) {
    const c = newCanvas(), g = c.getContext("2d"), pen = rookiePen(g), INK = pen.INK, back = view !== "front";
    pen.shape("#2f4a96", () => SUIT_PATH(g));
    pen.shape("#f4f4f4", () => { g.moveTo(140, 198); g.lineTo(170, 198); g.lineTo(224, 256); g.lineTo(188, 256); g.closePath(); });
    pen.shape("#233a78", () => { g.moveTo(96, 194); g.lineTo(128, back ? 206 : 214); g.lineTo(160, 194); g.lineTo(150, 186); g.lineTo(106, 186); g.closePath(); });
    if (back) label(g, "ACE", 118, 234);
    if (!back) {
      pen.shape("#f3e7cf", () => { g.ellipse(128, 152, 82, 64, 0, 0, Math.PI * 2); });
      cheeks(g, 178);
      eyeAt(g, pen, 102, 152, 24, 17, 14); eyeAt(g, pen, 172, 148, 16, 14, 10);
      g.strokeStyle = INK; g.lineWidth = 6; g.beginPath(); g.moveTo(96, 134); g.lineTo(122, 140); g.moveTo(160, 134); g.lineTo(184, 136); g.stroke();   // heavy lids
      g.lineWidth = 5; g.beginPath(); g.moveTo(138, 190); g.lineTo(160, 186); g.stroke();
    }
    // ear flaps
    [[1, 44], [-1, 212]].forEach(([s, x]) => pen.shape("#7a4a28", () => { g.moveTo(x, 104); g.lineTo(x - s * 12, 168); g.quadraticCurveTo(x - s * 4, 190, x + s * 22, 172); g.lineTo(x + s * 26, 108); g.closePath(); }));
    // cap dome
    pen.shape("#8a5a34", () => { g.moveTo(42, back ? 186 : 124); g.quadraticCurveTo(42, 20, 128, 16); g.quadraticCurveTo(214, 20, 214, back ? 186 : 124); g.quadraticCurveTo(128, back ? 206 : 104, 42, back ? 186 : 124); g.closePath(); });
    g.strokeStyle = "rgba(21,21,21,0.5)"; g.lineWidth = 3; g.beginPath(); g.moveTo(128, 18); g.lineTo(128, back ? 190 : 100); g.stroke();
    // goggle strap and goggles pushed up on the forehead
    pen.shape("#5a3418", () => { g.rect(44, 84, 168, 16); });
    if (!back) [[100, 88], [156, 88]].forEach(([x, y]) => { pen.shape("#e8b82e", () => { g.arc(x, y, 24, 0, Math.PI * 2); }); pen.shape("#3fd0c9", () => { g.arc(x, y, 16, 0, Math.PI * 2); }); g.fillStyle = "rgba(255,255,255,0.75)"; g.beginPath(); g.arc(x - 5, y - 6, 5, 0, Math.PI * 2); g.fill(); });
    else pen.shape("#e8b82e", () => { g.roundRect ? g.roundRect(116, 82, 24, 20, 5) : g.rect(116, 82, 24, 20); });
    pen.grain();
    return c;
  }

  // The three views of a pilot: { front, side, back }. 
  function pilotCanvases(idOrSpec) {
    const p = typeof idOrSpec === "string" ? PILOTS.find(x => x.id === idOrSpec) || PILOTS[0] : idOrSpec;
    if (p.id === "rookie") return { front: rookieCanvas(), side: rookieThreeQuarterCanvas(), back: rookieBackCanvas() };
    if (p.id === "blaster") return { front: blasterCanvas("front"), side: blasterCanvas("back"), back: blasterCanvas("back") };
    if (p.id === "ace") return { front: aceCanvas("front"), side: aceCanvas("back"), back: aceCanvas("back") };
    return { front: rookieCanvas(), side: rookieThreeQuarterCanvas(), back: rookieBackCanvas() };
  }

  function dotCanvas() {
    const c = document.createElement("canvas");
    c.width = c.height = 32;
    const g = c.getContext("2d");
    const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.4, "rgba(255,255,255,0.8)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 32, 32);
    return c;
  }

  root.SkimArt = { PILOTS, pilotCanvases, dotCanvas };
})(window);
