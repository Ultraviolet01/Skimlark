/*
 * Menus and flow: the pilot picker, a run (ready, flying, game over), the pilot name, the Ranks, quests and the
 * run card. There is one way to play and nothing to sign in to: pick a pilot and press PLAY.
 */
(function (root) {
  const cfg = root.SkimConfig, T = root.SkimTraits, Art = root.SkimArt, Looks = root.SkimLooks, Demo = root.SkimDemo;
  const $ = id => document.getElementById(id);
  const BEST_KEY = "skimlarkBest", PILOT_KEY = "skimlarkPilot", NAME_KEY = "skimlarkName", TOKEN_KEY = "skimlarkToken", ADDR_KEY = "skimlarkAddr", CHAIN_NAME_KEY = "skimlarkChainName";
  // Touch screen: a coarse pointer, or touch support without a mouse/trackpad as the main pointer (some phones and
  // in-app browsers don't report a coarse pointer).
  const isTouch = !!window.matchMedia && (matchMedia("(pointer: coarse)").matches ||
    (("ontouchstart" in window || (navigator.maxTouchPoints || 0) > 0) && !matchMedia("(pointer: fine)").matches));
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} },
  };

  let game;
  const S = {
    mode: null,             // "play" while a run screen is up, else null (home and the other panels)
    pilot: PILOT_IDS()[0],  // the chosen pilot's id
    name: null,             // the pilot name shown on the Ranks (optional)
    token: null,            // proves it's the same pilot to the server (issued after the Adena wallet signs in)
    address: null,          // the pilot's Gno.land wallet address
    runId: null, activeRunId: null, activeWait: null, sessionWait: null, startedReq: -1, runStatus: { text: "", kind: "" }, sessionReq: 0, runCounter: 0,
    quests: null,
    lastRun: null,          // the finished run, for the run card
  };
  function PILOT_IDS() { return Art.PILOTS.map(p => p.id); }
  const pilotInfo = id => Art.PILOTS.find(p => p.id === id) || Art.PILOTS[0];
  const PILOT_COLORS = { rookie: "#ff9a3c", blaster: "#ff4d5e", ace: "#3fd0c9" };
  const pilotColor = id => PILOT_COLORS[id] || pilotInfo(id).shell;   // pilots added later use their own colour
  // Each pilot's three views are drawn once and reused (they are textures for the game)
  const views = {};
  const pilotViews = id => views[id] || (views[id] = Art.pilotCanvases(id));

  // ---------- Helpers ----------
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  function show(panelId) {
    ["menuPanel", "pilotPanel", "lbPanel", "howPanel", "questPanel"].forEach(id => $(id).classList.toggle("show", id === panelId));
    if (panelId !== "questPanel") clearInterval(questTimer);
    if (panelId === "menuPanel") { refreshHome(); $("questStrip").classList.remove("show"); stopReveal(); }
  }
  function setStatus(el, text, kind) { el.textContent = text; el.className = "status" + (kind ? " " + kind : ""); }
  function readNum(key) { return Number(store.get(key)) || 0; }
  // lines: strings, or [text, "warn" | "good"]
  function setMsg(title, lines) {
    const body = lines.filter(Boolean).map(l => {
      const [text, kind] = Array.isArray(l) ? l : [l, ""];
      return '<span class="sub' + (kind ? " " + kind : "") + '">' + esc(text) + "</span>";
    }).join("");
    $("msg").innerHTML = esc(title) + body;
    $("msg").style.display = "block";
  }
  function controlsText() {
    return isTouch
      ? "Drag to fly the rocket up, down, left and right."
      : "Move the mouse to fly the rocket. Or use the keyboard: W/A/S/D or the arrow keys. The rocket stays put when you let go. F for full screen. P to pause.";
  }
  const startText = () => (isTouch ? "Tap to start" : "Press Space or click to start");
  const portraitTip = () => (window.innerHeight > window.innerWidth ? "Tip: turn your phone sideways for a bigger view." : "");


  async function apiCall(path, body, token) {
    const opts = { method: body ? "POST" : "GET", headers: {} };
    if (body) { opts.headers["content-type"] = "application/json"; opts.body = JSON.stringify(body); }
    if (token) opts.headers.authorization = "Bearer " + token;
    let res;
    if (location.protocol === "file:") {   // no server when the page is opened as a file
      const err = new Error("Leaderboard server not reachable"); err.offline = true; throw err;
    }
    try { res = await fetch(cfg.leaderboard.apiBase + path, opts); }
    catch (e) { const err = new Error("Leaderboard server not reachable"); err.offline = true; throw err; }
    let data = null;
    try { data = await res.json(); } catch (e) {}
    if (!res.ok) {
      const err = new Error((data && data.error) || "Leaderboard server error " + res.status);
      err.status = res.status;
      if (res.status === 404 && !data) err.offline = true;
      throw err;
    }
    return data;
  }

  // ---------- Start ----------
  function start() {
    S.pilot = PILOT_IDS().includes(store.get(PILOT_KEY)) ? store.get(PILOT_KEY) : PILOT_IDS()[0];
    S.name = store.get(NAME_KEY) || null;
    S.token = store.get(TOKEN_KEY) || null;
    S.address = store.get(ADDR_KEY) || null;
    if (S.token && !S.address) { S.token = null; S.name = null; store.del(TOKEN_KEY); store.del(NAME_KEY); }   // an old Google session: connect Adena instead
    game = root.SkimGame.init({ onReady, onStart, onEnd, onRetry: playAgain, onLaunch: launch });
    buildPilotPicker();
    applyPilot();
    loadAccount();
    $("playBtn").onclick = play;
    $("pilotChip").onclick = () => (S.token ? openPilotName() : connectAdena());
    $("lbBtn").onclick = openLeaderboard;
    $("howBtn").onclick = openHow;
    $("howBack").onclick = () => show("menuPanel");
    $("lbBack").onclick = () => show("menuPanel");
    $("lbRefresh").onclick = openLeaderboard;
    $("questBtn").onclick = openQuests;
    $("questBack").onclick = () => show("menuPanel");
    $("questRefresh").onclick = openQuests;
    $("pilotBack").onclick = () => show("menuPanel");
    $("pilotSave").onclick = savePilotName;
    $("signOut").onclick = signOut;
    $("adenaBtn").onclick = connectAdena;
    $("chainBtn").onclick = saveOnChain;
    $("pilotInput").addEventListener("keydown", e => { if (e.key === "Enter") savePilotName(); });
    setupFullscreen();
    setupSound();
    placeHero();
    window.addEventListener("resize", () => setTimeout(placeHero, 50));
    // Space or Enter on the home screen plays
    window.addEventListener("keydown", e => {
      if (!$("menuPanel").classList.contains("show") || e.repeat || /INPUT|TEXTAREA/.test(e.target.tagName)) return;
      if (e.code === "Space" || e.code === "Enter") { e.preventDefault(); play(); }
      else if (e.code === "ArrowLeft" || e.code === "ArrowRight") {
        const ids = PILOT_IDS(), i = ids.indexOf(S.pilot);
        pickPilot(ids[(i + (e.code === "ArrowRight" ? 1 : ids.length - 1)) % ids.length]);
      }
    });
    $("hudMenuBtn").onclick = backToMenu;
    $("cardBtn").onclick = openCard;
    $("againBtn").onclick = playAgain;
    $("endHomeBtn").onclick = backToMenu;
    $("endLbBtn").onclick = () => { backToMenu(); openLeaderboard(); };
    window.addEventListener("keydown", e => {
      if (e.code === "KeyR" && !e.repeat && game.state === "dead" && !document.querySelector(".panel.show") && e.target.tagName !== "INPUT") playAgain();
    });
    // On click (not pointer down), so the tap ends on this screen and can't land on the game over card's buttons below
    $("hsScreen").addEventListener("click", hsContinue);
    window.addEventListener("keydown", e => {
      if (!$("hsScreen").classList.contains("show") || e.repeat) return;
      if (["Space", "Enter", "Escape", "NumpadEnter"].includes(e.code)) { e.preventDefault(); hsContinue(); }
    });
    $("cardClose").onclick = closeCard;
    $("cardSave").onclick = saveCard;
    $("cardShare").onclick = shareCard;
    $("cardX").onclick = shareToX;
    $("cardFmtWide").onclick = () => setCardFormat("wide");
    $("cardFmtSquare").onclick = () => setCardFormat("square");
    window.addEventListener("keydown", e => {
      if (e.key !== "Escape") return;
      if ($("cardPanel").classList.contains("show")) closeCard();
      else if (game.state === "dead" && !document.querySelector(".panel.show")) backToMenu();
    });
    refreshHome();
  }

  // ---------- How to play: five swipeable pages ----------
  let howPage = 0, howBuilt = false;
  const HOW_PAGES = 7;
  function openHow() {
    if (!howBuilt) { buildHow(); howBuilt = true; }
    goHow(0, true);
    show("howPanel");
  }
  function goHow(i, instant) {
    howPage = Math.max(0, Math.min(HOW_PAGES - 1, i));
    const track = $("howTrack");
    track.style.transition = instant ? "none" : "";
    track.style.transform = "translateX(" + (-howPage * 100) + "%)";
    $("howStep").textContent = (howPage + 1) + " / " + HOW_PAGES;
    [...$("howDots").children].forEach((d, k) => { d.classList.toggle("on", k === howPage); d.setAttribute("aria-selected", k === howPage); });
    $("howPrev").style.visibility = howPage ? "visible" : "hidden";
    const last = howPage === HOW_PAGES - 1;
    $("howNext").textContent = last ? "PLAY" : "Next";
    $("howNext").classList.toggle("how-play", last);
    [...track.children].forEach((pg, k) => pg.setAttribute("aria-hidden", k !== howPage));
  }
  const canvasImg = (c, cls) => '<img class="' + cls + '" alt="" src="' + c.toDataURL() + '">';
  function keycap(k, wide) { return '<span class="keycap' + (wide ? " wide" : "") + '">' + k + "</span>"; }
  function buildHow() {
    // Page 1: the player's own controls (touch or keyboard and mouse)
    const mouseSvg = '<svg class="how-mouse" viewBox="0 0 40 60" aria-hidden="true"><rect x="3" y="3" width="34" height="54" rx="17"/><path d="M20 3v18M3 21h34"/><rect x="17" y="10" width="6" height="8" rx="3" class="wheel"/></svg>';
    const fingerSvg = '<svg class="how-finger" viewBox="0 0 120 120" aria-hidden="true"><path class="trail" d="M30 90 C 50 70, 70 80, 92 40"/><path class="arrow" d="M84 36 L94 38 L92 48"/><circle class="touch" cx="30" cy="90" r="14"/><circle class="touch-dot" cx="30" cy="90" r="5"/></svg>';
    if (isTouch) {
      $("howControls").innerHTML = '<div class="ctl-touch">' + fingerSvg + "</div>";
      $("howControlsText").innerHTML = "<li><b>Drag anywhere</b> to fly up, down, left and right. Your finger never covers the rocket.</li>" +
        "<li><b>Tap</b> to start a run.</li><li><b>Pause</b> with the button top left. Resume counts down 3, 2, 1 so you can get ready.</li><li>Turn your phone sideways for a bigger view.</li>";
    } else {
      $("howControls").innerHTML = '<div class="ctl-row"><div class="ctl-keys"><div>' + keycap("W") + '</div><div>' + keycap("A") + keycap("S") + keycap("D") +
        '</div></div><span class="ctl-or">or</span><div class="ctl-keys"><div>' + keycap("&uarr;") + '</div><div>' + keycap("&larr;") + keycap("&darr;") + keycap("&rarr;") +
        '</div></div><span class="ctl-or">or</span>' + mouseSvg + "</div>";
      $("howControlsText").innerHTML = "<li><b>Mouse:</b> the rocket follows it. <b>Keys:</b> it stays where you leave it.</li>" +
        "<li>" + keycap("Space", true) + " or click to start. " + keycap("R") + " to play again after a crash.</li>" +
        "<li>" + keycap("F") + " full screen. " + keycap("M") + " sound on or off.</li>" +
        "<li>" + keycap("P") + " or " + keycap("Esc") + " pauses. Resume counts down 3, 2, 1 so you can get ready.</li>";
    }
    // Page 3: the real in-game pickup icons
    const I = root.SkimPickups.icons, P = cfg.game.pickups, TYPES = root.SkimPickups.TYPES;
    const bubble = type => { const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d");
      g.drawImage(I.bubbleCanvas(false, TYPES[type].color), 0, 0, 128, 128); g.drawImage(I.iconCanvas(type, false), 12, 12, 104, 104); g.drawImage(I.bubbleCanvas(true), 0, 0, 128, 128); return c; };
    const items = [
      [canvasImg(I.stardustCanvas(), "pk-ic"), "Stardust", "Every " + P.stardustPerLife + " = an extra life (max " + P.maxLives + ")."],
      [canvasImg(I.hornCanvas(), "pk-ic"), "Golden Horn", "Rare. Worth " + P.hornStardust + " Stardust."],
      [canvasImg(bubble("dash"), "pk-ic"), TYPES.dash.name, "x" + P.dashSpeedMult + " speed and smash through anything for " + P.dashSeconds + " s."],
      [canvasImg(bubble("magnet"), "pk-ic"), TYPES.magnet.name, "Pulls in Stardust and Horns for " + P.magnetSeconds + " s."],
      [canvasImg(bubble("slow"), "pk-ic"), TYPES.slow.name, "Slows everything down for " + P.slowSeconds + " s."],
      [canvasImg(bubble("nova"), "pk-ic"), TYPES.nova.name, "Clears every small obstacle on screen."],
      [canvasImg(bubble("radar"), "pk-ic"), TYPES.radar.name, "Outlines obstacles for " + P.radarSeconds + " s. Deep Cosmic Zone only."],
      [canvasImg(bubble("mystery"), "pk-ic"), TYPES.mystery.name, "A random power-up."],
    ];
    $("howPickups").innerHTML = items.map(([ic, n, d]) => '<div class="pk">' + ic + '<div><div class="pk-n">' + esc(n) + '</div><div class="pk-d">' + esc(d) + "</div></div></div>").join("");
    // Page 4: the zones as a path, with their real lengths
    const ZC = { outer: "#7a8cff", belt: "#d8a46a", drift: "#3ad0ff", deep: "#b04cff", milky: "#ffd27a" };
    const ZD = { outer: "Open space. A balanced mix to warm up.", belt: "A packed asteroid field, with big rocks.", drift: "Debris that drifts hard sideways.",
      deep: "Darker, and you see less far ahead.", milky: "The finale: everything moves." };
    $("howZones").innerHTML = cfg.game.zones.map((z, k) => '<div class="zn" style="--zc:' + ZC[z.id] + '"><div class="zn-dot">' + (k + 1) + '</div><div class="zn-body"><div class="zn-n">' +
      esc(z.name) + ' <span class="zn-t">' + T.zoneMinutes(k) + ' min</span></div><div class="zn-d">' + esc(ZD[z.id] || "") + "</div></div></div>").join("");
    // Page 5: the three pilots
    $("howModes").innerHTML = Art.PILOTS.map(p => '<div class="md" style="--pc:' + pilotColor(p.id) + '">' + canvasImg(pilotViews(p.id).front, "md-face") +
      '<div class="md-n">' + esc(p.name) + "</div><ul><li>" + esc(p.tagline) + "</li></ul></div>").join("");
    // Page 6: a sample streak, 4 days in, with the day-6 reward ahead
    $("howStreak").innerHTML = '<div class="hs-top">' + bigFlame(4, false) + '<div class="qs-big">4<span>DAY STREAK</span></div></div>' +
      '<div class="road">' + [4, 5, 6].map(d => '<div class="rd' + (d === 4 ? " lit" : "") + (d === 5 ? " today" : "") + (d === 6 ? " reward" : "") + '">' +
        (d === 6 ? '<div class="rd-gift">' + G(HEART) + "<b>+" + Q.streakLives(6) + "</b></div>" : G(Q.GLYPH_PATHS.flame)) + '<span class="rd-d">' + (d === 5 ? "TODAY" : "DAY " + d) + "</span></div>").join("") + "</div>";
    // Page 7: Gno.land in three pictures: connect, play, save on-chain
    $("howChain").innerHTML = '<div class="hw"><div class="hw-b">1<span>Connect Adena</span></div><i>›</i><div class="hw-b">2<span>Fly a run</span></div><i>›</i><div class="hw-b">3<span>Save on-chain</span></div></div>';
    // Dots, buttons, keys and swipe
    $("howDots").innerHTML = Array.from({ length: HOW_PAGES }, (_, k) => '<button class="how-dot" role="tab" aria-label="Page ' + (k + 1) + '"></button>').join("");
    [...$("howDots").children].forEach((d, k) => { d.onclick = () => goHow(k); });
    $("howPrev").onclick = () => goHow(howPage - 1);
    $("howNext").onclick = () => { if (howPage < HOW_PAGES - 1) goHow(howPage + 1); else { show("menuPanel"); play(); } };
    window.addEventListener("keydown", e => {
      if (!$("howPanel").classList.contains("show")) return;
      if (e.key === "ArrowRight") goHow(howPage + 1);
      else if (e.key === "ArrowLeft") goHow(howPage - 1);
      else if (e.key === "Escape") show("menuPanel");
    });
    let sx = null;
    $("howViewport").addEventListener("pointerdown", e => { sx = e.clientX; });
    $("howViewport").addEventListener("pointerup", e => {
      if (sx == null) return;
      const dx = e.clientX - sx; sx = null;
      if (Math.abs(dx) > 50) goHow(howPage + (dx < 0 ? 1 : -1));
    });
  }

  // ---------- Sound: speaker buttons open the sound panel (music / sound effects), M key, button clicks ----------
  function setupSound() {
    const A = root.SkimAudio, panel = $("soundPanel");
    if (!A) { ["muteBtn", "hudMuteBtn"].forEach(id => { $(id).style.display = "none"; }); return; }
    let anchor = null;
    const sync = () => {
      document.body.classList.toggle("muted", A.isMuted());
      $("musicTgl").setAttribute("aria-checked", A.musicOn() ? "true" : "false");
      $("sfxTgl").setAttribute("aria-checked", A.sfxOn() ? "true" : "false");
      const t = A.isMuted() ? "Sound off" : !A.musicOn() ? "Music off" : !A.sfxOn() ? "Sound effects off" : "Sound on";
      ["muteBtn", "hudMuteBtn"].forEach(id => { $(id).title = t + " (M)"; });
    };
    const close = () => { panel.classList.remove("show"); anchor = null; };
    const open = btn => {
      anchor = btn; panel.classList.add("show");
      const r = btn.getBoundingClientRect(), w = panel.offsetWidth;
      panel.style.top = Math.round(r.bottom + 8) + "px";
      panel.style.left = Math.round(Math.max(8, Math.min(innerWidth - w - 8, r.right - w))) + "px";
    };
    const onBtn = e => { A.unlock(); if (anchor === e.currentTarget) close(); else open(e.currentTarget); };
    $("muteBtn").onclick = onBtn;
    $("hudMuteBtn").onclick = onBtn;
    $("musicTgl").onclick = () => { A.unlock(); A.setMusic(!A.musicOn()); sync(); };
    $("sfxTgl").onclick = () => { A.unlock(); A.setSfx(!A.sfxOn()); sync(); };
    // Click outside closes the panel; Esc closes it without leaving the screen; any other key (like Space to fly) closes it too
    document.addEventListener("pointerdown", e => { if (anchor && !panel.contains(e.target) && !e.target.closest(".mute-btn")) close(); });
    window.addEventListener("keydown", e => {
      if (!anchor || e.code === "KeyM") return;
      close();
      if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); }
    }, true);
    window.addEventListener("resize", close);
    // M switches all sound off, or back on
    const toggleAll = () => { A.unlock(); A.setMuted(!A.isMuted()); sync(); if (!A.isMuted()) A.play("click"); };
    window.addEventListener("keydown", e => { if (e.code === "KeyM" && !e.repeat && !/INPUT|TEXTAREA/.test(e.target.tagName)) toggleAll(); });
    // A soft click on menu buttons (not while flying, and not the speaker buttons themselves)
    document.addEventListener("click", e => {
      const b = e.target.closest && e.target.closest("button");
      if (b && !b.classList.contains("mute-btn") && !document.body.classList.contains("flying")) A.play("click");
    });
    sync();
  }

  // ---------- Full screen (button, HUD button, F key) ----------
  function setupFullscreen() {
    const el = document.documentElement;
    const supported = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
    const isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
    const toggle = () => {
      try {
        const r = isFull()
          ? (document.exitFullscreen || document.webkitExitFullscreen).call(document)
          : (el.requestFullscreen || el.webkitRequestFullscreen).call(el);
        if (r && r.catch) r.catch(() => {});
      } catch (e) {}
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    };
    const sync = () => {
      document.body.classList.toggle("is-fullscreen", isFull());
      const label = isFull() ? "Exit full screen" : "Full screen";
      document.querySelectorAll(".fs-label").forEach(l => { l.textContent = label; });
      document.querySelectorAll(".fs-btn").forEach(b => { b.title = label + " (F)"; });
    };
    ["fsBtn", "hudFsBtn"].forEach(id => {
      $(id).classList.toggle("unsupported", !supported);
      $(id).onclick = toggle;
    });
    document.addEventListener("fullscreenchange", sync);
    document.addEventListener("webkitfullscreenchange", sync);
    window.addEventListener("keydown", e => {
      if (!supported || e.repeat || e.code !== "KeyF" || /INPUT|TEXTAREA/.test(e.target.tagName)) return;
      toggle();
    });
    sync();
  }

  // ---------- Home screen: the three pilots ----------
  const dataUrl = c => c.toDataURL();
  function buildPilotPicker() {
    const box = $("pilotPick");
    box.innerHTML = "";
    Art.PILOTS.forEach(p => {
      const b = document.createElement("button");
      b.className = "pilot-card"; b.dataset.pilot = p.id; b.setAttribute("role", "radio");
      b.style.setProperty("--pc", pilotColor(p.id));
      b.innerHTML = '<img alt="" src="' + dataUrl(pilotViews(p.id).front) + '"><span class="pn">' + esc(p.name) + "</span>";
      b.onclick = () => pickPilot(p.id);
      box.appendChild(b);
    });
  }
  function pickPilot(id) {
    if (!PILOT_IDS().includes(id)) return;
    S.pilot = id;
    store.set(PILOT_KEY, id);
    applyPilot();
    refreshHome();
  }
  // Puts the chosen pilot and its rocket on the home screen (and in the next run)
  function applyPilot() {
    const v = pilotViews(S.pilot);
    game.configure({ riderCanvas: v.front, riderPoses: { side: v.side, back: v.back }, look: Looks.forPilot(S.pilot) });
  }
  function refreshHome() {
    const p = pilotInfo(S.pilot);
    document.querySelectorAll(".pilot-card").forEach(el => {
      const on = el.dataset.pilot === S.pilot;
      el.classList.toggle("on", on); el.setAttribute("aria-checked", on ? "true" : "false");
    });
    $("pilotBlurb").innerHTML = "<b>" + esc(p.name) + "</b> &middot; " + esc(p.tagline);
    $("playBtn").style.setProperty("--pc", pilotColor(p.id));
    $("bestLabel").textContent = "BEST";
    $("bestLv").textContent = "";
    $("bestValue").textContent = readNum(BEST_KEY) > 0 ? readNum(BEST_KEY).toLocaleString() + " pts" : "—";
    if (!S.connecting && !S.chipFlash) $("pilotChipText").textContent = S.name || (S.token ? "Set pilot name" : "Connect");
    $("pilotChip").classList.toggle("signin", !S.token);
    $("pilotDot").classList.toggle("on", !!S.name);
    $("keyHint").textContent = (S.token ? "SPACE to play" : "SPACE to connect & play") + "  ·  ← → pilot  ·  F full screen";
    document.querySelector("#playBtn .play-label").textContent = S.token ? "PLAY" : "CONNECT & PLAY";
    $("playBtn").classList.toggle("needs-wallet", !S.token);
    placeHero();
  }
  // On tall screens, place the home screen rocket in the gap between PLAY and the bottom buttons
  function placeHero() {
    if (!game || innerWidth >= innerHeight) { game && game.setHeroScreenY(null); return; }
    const top = $("playBtn").getBoundingClientRect().bottom, bottom = document.querySelector(".home-bottom").getBoundingClientRect().top;
    game.setHeroScreenY(bottom > top ? ((top + bottom) / 2) / innerHeight : null);
  }

  // ---------- A run ----------
  function play() {
    // Every run is saved on-chain, so a wallet is connected first (PLAY connects, then flies)
    if (!S.token) { connectAdena().then(() => { if (S.token && $("menuPanel").classList.contains("show")) play(); }); return; }
    S.mode = "play";
    applyPilot();
    show(null);
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    game.toReady();
  }
  function backToMenu() {
    showEndBar(false);
    S.autoStart = false;
    closeCard();
    S.sessionReq++;
    S.mode = null;
    setFlying(false);
    game.toMenu();
    show("menuPanel");
  }
  function setFlying(on) {
    document.body.classList.toggle("flying", on);
    $("hudMenuBtn").style.display = on ? "none" : "block";
    $("hudFsBtn").style.display = on ? "none" : "";
  }

  function onReady() {
    S.bankLives = Demo.lives();
    game.configure({ bestToBeat: readNum(BEST_KEY), bankLives: S.bankLives });
    showEndBar(false);
    closeCard();
    setFlying(false);
    renderReady();
    requestSession();
    stopReveal();
    S.quests = Demo.view();
    renderQuestStrip();
  }
  function renderReady() {
    const p = pilotInfo(S.pilot);
    setMsg("READY, " + p.name, [
      "Best score on this device: " + readNum(BEST_KEY).toLocaleString() + " pts",
      S.bankLives ? ["Streak lives: " + S.bankLives + " banked. Used after your Stardust lives run out", "good"] : "",
      S.runStatus.text ? [S.runStatus.text, S.runStatus.kind] : "",
      controlsText(),
      portraitTip(),
      startText(),
    ]);
  }

  // A run with a pilot name is registered with the Ranks before take-off. Without a name the run is just for you.
  async function requestSession() {
    S.runId = null; S.runSeed = null; S.sessionPending = false;
    const req = ++S.sessionReq;
    if (!S.token || !S.name) {
      S.runStatus = { text: "Not on the Ranks: connect your Adena wallet and set a pilot name (top right on the home screen) to get ranked", kind: "" };
      renderReady();
      autoStartIfWaiting();
      return;
    }
    S.runStatus = { text: "Checking in with the Ranks...", kind: "" };
    renderReady();
    const call = apiCall("/run/start", { pilot: S.pilot }, S.token);
    S.sessionWait = { req, promise: call.then(r => r.runId, () => null) };
    S.sessionPending = true;
    try {
      const r = await call;
      if (req !== S.sessionReq) return;
      S.sessionPending = false;
      // The server picks the run's seed (the layout of rocks and pickups) and replays the run with it at the end
      if (S.startedReq !== req) { S.runId = r.runId; S.runSeed = r.seed; game.configure({ bankLives: r.bank || 0 }); }
      S.runStatus = { text: "This run counts for the Ranks as " + S.name, kind: "good" };
    } catch (e) {
      if (req !== S.sessionReq) return;
      S.sessionPending = false;
      if (e.status === 401) { S.token = null; store.del(TOKEN_KEY); }
      S.runStatus = { text: "This run won't be on the Ranks (" + e.message + ")", kind: "warn" };
    }
    if (game.state === "ready") renderReady();
    autoStartIfWaiting();
  }

  function onStart() {
    setFlying(true);
    showEndBar(false);
    S.autoStart = false;
    $("cardBtn").style.display = "none";
    $("chainBtn").style.display = "none";
    S.chainTicket = null;
    S.lastRun = null;
    $("msg").style.display = "none";
    S.runCounter++;
    // The run's Ranks session. On a phone the player often taps to fly before the server has answered;
    // then the run waits for that answer (activeWait) and submits with it at the end, instead of being lost.
    S.activeRunId = S.runId;
    S.activeWait = !S.runId && S.sessionWait && S.sessionWait.req === S.sessionReq ? S.sessionWait.promise : null;
    S.startedReq = S.sessionReq;
    S.runId = null;
    // Tell the server the rocket took off (the run time counts from here)
    if (S.activeRunId || S.activeWait) runSession().then(id => (id ? apiCall("/run/fly", { runId: id }, S.token) : null)).catch(() => null);
    stopReveal();
    renderQuestStrip();
    startLiveQuests();
  }
  // The run's session id: known at the start, or still on its way from the server (the run waits for it)
  function runSession() {
    return S.activeRunId ? Promise.resolve(S.activeRunId) : (S.activeWait || Promise.resolve(null));
  }

  function onEnd(result) {
    setFlying(false);
    clearInterval(liveTimer);
    $("questToast").classList.remove("show");
    rememberRun(result);
    const prevBest = readNum(BEST_KEY), value = result.score;
    store.set(BEST_KEY, String(Math.max(prevBest, value)));
    gameOver(result, value, prevBest);
    // Quests, badges, the streak and streak lives: the same rules as ever, kept on this device
    const q = Demo.finish(result);
    if (q.badges.length) revealBadges(q.badges);
    if (q.livesEarned) revealBadges([{ lives: q.livesEarned, day: q.streakDay }]);
    S.quests = Demo.view();
    goNotes(questLines(q));
    renderGoQuests();
    renderQuestStrip();
    const run = S.runCounter;
    const live = () => run === S.runCounter && game.state === "dead";
    if (!S.activeRunId && !S.activeWait) {
      goStatus([S.name ? "Not on the Ranks: this run wasn't registered" : "Not ranked: connect your Adena wallet and set a pilot name on the home screen to join the Ranks", ""]);
      return;
    }
    goStatus(["Sending to the Ranks...", "wait"]);
    runSession()
      .then(runId => {
        if (!runId) throw new Error("this run was not registered with the Ranks");
        // The recorded steering: the server replays it to get the run's real distance, near misses and pickups
        return apiCall("/run/finish", { runId, inputs: result.inputs, meters: result.meters }, S.token);
      })
      .then(r => {
        if (r.best > 0) store.set(BEST_KEY, String(Math.max(readNum(BEST_KEY), r.best)));
        if (r.quests && r.quests.rec) { Demo.sync(r.quests.rec); S.quests = Demo.view(); S.bankLives = Demo.lives(); renderGoQuests(); renderQuestStrip(); }   // the account's saved record is the truth
        if (!live()) return;
        if (r.status === "validated" && S.lastRun) S.lastRun.rank = r.rank || null;
        goStatus(r.status === "validated"
          ? ["Ranks: " + r.points.toLocaleString() + " pts" + (r.rank ? ", rank " + r.rank : ""), "good", r.rank]
          : ["Not counted: " + (r.reason || r.status), "warn"]);
        if (r.status === "validated" && r.chain) offerChain(r.chain);
      })
      .catch(e => { if (live()) goStatus(["Not sent to the Ranks: " + e.message, "warn"]); });
  }

  // ---------- Game over screen ----------
  // A beat after the crash, then GAME OVER, the distance counting up, the best (or a NEW BEST burst), the run's
  // stats, where it ranks, today's quests, and a big PLAY AGAIN with Share, Ranks and Home.
  let goAnim = null;
  const ZONE_COLORS = { outer: "#4fa8ff", belt: "#d08a4e", drift: "#c58bff", deep: "#3fd0c9", milky: "#ffcf4d" };
  function gameOver(result, value, prevBest) {
    const z = T.zoneAt(result.meters), p = pilotInfo(S.pilot);
    const newBest = value > prevBest && value > 0;   // the very first run counts too: it sets the first best
    const el = $("gameOver");
    el.style.setProperty("--tc", newBest ? "#ffcf4d" : pilotColor(p.id));   // the card glows in the pilot's colour, gold for a new best
    el.classList.toggle("best", newBest);
    $("goMode").textContent = p.name + " · " + z.zone.name + (z.loop > 1 ? " loop " + z.loop : "");
    $("goLabel").textContent = "TOTAL POINTS";
    $("goFormula").textContent = result.meters.toLocaleString() + " m flown + " + (result.nearMisses || 0) + " near misses × " + T.NEAR_MISS_POINTS + " = " + result.score.toLocaleString() + " pts";
    $("goFace").style.display = "";
    $("goFace").src = dataUrl(pilotViews(p.id).front);
    // Best: a NEW BEST burst, the first run, or how far short of it
    const bestBox = $("goBest");
    bestBox.className = "go-best" + (newBest ? " new" : "");
    bestBox.innerHTML = newBest
      ? '<div class="nb">NEW BEST!</div><div class="go-small">' + (prevBest > 0 ? "Previous best " + prevBest.toLocaleString() + " pts"
        : "Your first run: the one to beat next time") + "</div>"
      : prevBest <= 0
      ? '<div class="go-small">No score yet</div>'
      : '<div class="go-bestrow"><span>BEST</span><b>' + Math.max(prevBest, value).toLocaleString() + ' pts</b></div><div class="go-bar"><i style="width:' +
        Math.min(100, Math.round((value / prevBest) * 100)) + '%"></i></div><div class="go-small">' + (value === prevBest ? "Equal to your best!" : (prevBest - value).toLocaleString() + " pts short of your best") + "</div>";
    // Stats tiles
    const secs = Math.round((result.durationMs || 0) / 1000);
    const tiles = [
      ["DISTANCE", result.meters.toLocaleString() + " m"],
      ["TIME", Math.floor(secs / 60) + ":" + String(secs % 60).padStart(2, "0")],
      ["STARDUST", (result.stardust || 0).toLocaleString()],
      ["NEAR MISSES", (result.nearMisses || 0).toLocaleString()],
    ];
    $("goStats").style.setProperty("--n", tiles.length);
    $("goStats").dataset.n = tiles.length;
    $("goStats").innerHTML = tiles.map(([k, v, col], i) => '<div class="go-tile' + (k === "ZONE" ? " zone" : "") + '" style="--i:' + i + (col ? ";--zc:" + col : "") + '"><span>' + k + "</span><b>" + esc(v) + "</b></div>").join("");
    $("goNotes").innerHTML = "";
    goStatus(["", ""]);
    renderGoQuests();
    // The distance counts up
    cancelAnimationFrame(goAnim);
    const total = $("goTotal"), t0 = performance.now(), dur = Math.min(1400, 500 + value / 8);
    total.textContent = "0";
    total.parentNode.classList.remove("landed");
    const tick = now => {
      const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      total.textContent = Math.round(value * e).toLocaleString();
      if (k < 1) goAnim = requestAnimationFrame(tick);
      else total.parentNode.classList.add("landed");   // a small pop when the count lands
    };
    $("msg").style.display = "none";
    clearTimeout(S.goTimer);
    el.classList.remove("show");
    S.goTimer = setTimeout(() => {   // a short beat to see the crash first
      if (game.state !== "dead") return;
      const showCard = () => {
        el.classList.add("show");
        document.body.classList.add("game-over");
        goAnim = requestAnimationFrame(tick);
      };
      if (newBest) showHighScore(value, prevBest, showCard);   // a new best gets its own moment first
      else showCard();
    }, 550);
  }


  // ---------- New high score: full screen, the pilot's rocket flies in, tap to go on to the game over card ----------
  let hsDone = null, hsReadyTimer = 0;
  function showHighScore(value, prevBest, done) {
    const el = $("hsScreen");
    if (!$("hsStreaks").children.length) {
      // Speed streaks fly out from the vanishing point, all around, past the rocket (a warp jump)
      let html = "";
      for (let i = 0; i < 28; i++) {
        const a = Math.random() * 360, d = 0.55 + Math.random() * 0.5;
        html += '<i class="hs-streak" style="--a:' + a.toFixed(1) + "deg;--w:" + Math.round(70 + Math.random() * 150) + "px;--h:" + (2 + Math.random() * 3).toFixed(1) +
          "px;--d:" + d.toFixed(2) + "s;--dl:" + (-Math.random() * d).toFixed(2) + 's"></i>';
      }
      // Teal sparkles around where the rocket flies (kept clear of the score at the top)
      for (let i = 0; i < 9; i++) {
        html += '<i class="hs-spark" style="left:' + (22 + Math.random() * 60).toFixed(1) + "%;top:" + (30 + Math.random() * 45).toFixed(1) + "%;--s:" +
          Math.round(10 + Math.random() * 14) + "px;--d:" + (1.2 + Math.random() * 1.2).toFixed(2) + "s;--dl:" + (-Math.random() * 2).toFixed(2) + 's"></i>';
      }
      $("hsStreaks").innerHTML = html;
    }
    $("hsScore").textContent = value.toLocaleString() + " pts";
    $("hsSub").textContent = prevBest > 0 ? "Previous best " + prevBest.toLocaleString() + " pts" : "Your first best!";
    hsDone = done;
    el.classList.remove("ready", "gone");
    el.classList.add("show");
    sfx("highScore");
    game.celebrate($("hsCanvas"), {
      onVanishPoint: (x, y) => { el.style.setProperty("--vx", x.toFixed(1) + "%"); el.style.setProperty("--vy", y.toFixed(1) + "%"); },
      onFlyAway: () => sfx("hsFlyAway"),
      onGone: () => { el.classList.add("gone"); sfx("hsVanish"); },   // a sparkle where it disappears into the light
    });
    clearTimeout(hsReadyTimer);
    hsReadyTimer = setTimeout(() => el.classList.add("ready"), 1200);   // "Tap to continue" once the rocket has landed
  }
  function closeHighScore(instant) {
    const el = $("hsScreen");
    if (!el.classList.contains("show") || el.classList.contains("closing")) return;
    clearTimeout(hsReadyTimer);
    const done = hsDone; hsDone = null;
    if (game.state === "dead" && done) done();   // the game over card comes in underneath while this fades out
    const finish = () => { el.classList.remove("show", "ready", "closing", "gone"); game.stopCelebrate(); };
    if (instant) finish();
    else { el.classList.add("closing"); setTimeout(finish, 280); }
  }
  function hsContinue() { if ($("hsScreen").classList.contains("ready")) closeHighScore(); }
  // [text, kind ("good" | "warn" | "wait" | ""), rank]
  function goStatus([text, kind, rank]) {
    const el = $("goRank");
    el.className = "go-rank" + (kind ? " " + kind : "") + (text ? "" : " empty");
    el.innerHTML = (rank ? '<span class="go-rk">#' + rank + "</span>" : "") + "<span>" + esc(text || "") + "</span>";
  }
  function goNotes(list) {
    $("goNotes").innerHTML = (list || []).map(l => '<div class="go-note">' + esc(Array.isArray(l) ? l[0] : l) + "</div>").join("");
  }
  // Today's quests on the game over card 
  function renderGoQuests() {
    const box = $("goQuests"), r = S.quests;
    if (!r || S.mode !== "play") { box.innerHTML = ""; box.style.display = "none"; return; }
    box.style.display = "";
    box.innerHTML = '<div class="go-qh">TODAY\'S QUESTS <b>' + r.daily.filter(q => q.done).length + "/3</b></div>" + r.daily.map(q =>
      '<div class="go-q' + (q.done ? " done" : "") + '" style="--c:' + q.badge.color + '">' + badgeIcon(q.badge, q.done ? Math.max(0, q.badge.tier) : -1, "mini") +
      '<span class="go-qt">' + esc(q.title) + '</span><span class="go-qbar"><i style="width:' + (q.done ? 100 : Math.round((q.progress / q.target) * 100)) + '%"></i></span>' +
      '<span class="go-qp">' + (q.done ? "Done" : fmtProgress(q)) + "</span></div>").join("");
  }

  // ---------- Game over: PLAY AGAIN restarts straight away ----------
  function showEndBar(on) {
    $("endBar").classList.toggle("show", on);
    if (!on) { clearTimeout(S.goTimer); cancelAnimationFrame(goAnim); $("gameOver").classList.remove("show"); document.body.classList.remove("game-over"); hsDone = null; closeHighScore(true); }
    $("hudMenuBtn").style.display = on || document.body.classList.contains("flying") ? "none" : "block";   // Home in the bar replaces it
    if (on) {
      S.crashedAt = performance.now();
      $("endHint").textContent = isTouch ? "" : "Space or R to play again  ·  Esc for Home";
    }
  }

  function autoStartIfWaiting() {
    if (S.autoStart && game.state === "ready") { S.autoStart = false; launch(); }
  }
  // Take-off. A ranked run waits for its session from the server, which chooses the seed it will replay the run with.
  function launch() {
    if (game.state !== "ready") return;
    if (S.sessionPending) { S.autoStart = true; return; }   // starts the moment the Ranks answer (see requestSession)
    game.start(S.runId ? S.runSeed : null);
  }


  let cardCanvas = null, cardFormat = "wide";
  function drawCard() {
    cardCanvas = root.SkimCard.render(S.lastRun, cardFormat);
    $("cardImg").src = cardCanvas.toDataURL("image/png");
    $("cardImg").className = cardFormat;
    $("cardFmtWide").classList.toggle("on", cardFormat === "wide");
    $("cardFmtSquare").classList.toggle("on", cardFormat === "square");
  }
  async function openCard() {
    if (!S.lastRun) return;
    await root.SkimCard.ready();
    drawCard();
    $("cardShare").style.display = navigator.share ? "" : "none";   // the system share menu, where there is one
    setStatus($("cardStatus"), "");
    $("cardPanel").classList.add("show");
  }
  function closeCard() { $("cardPanel").classList.remove("show"); }
  function setCardFormat(f) { cardFormat = f; if (S.lastRun) drawCard(); }

  const cardName = () => "skimlark-" + S.lastRun.score + "pts-" + cardFormat + ".png";
  const cardText = () => {
    const r = S.lastRun;
    return "I scored " + r.score.toLocaleString() + " points in Skimlark as " + r.pilotName + (r.rank ? " and I'm #" + r.rank + " on the Ranks" : "") +
      (r.newBest ? " (new best)" : "") + ". Can you beat it? #Skimlark";
  };
  const cardUrl = () => (/^https?:$/.test(location.protocol) ? location.origin + location.pathname : "");
  function cardBlob() { return new Promise(res => cardCanvas.toBlob(res, "image/png")); }

  async function saveCard() {
    if (!cardCanvas) return;
    const url = URL.createObjectURL(await cardBlob());
    const a = document.createElement("a");
    a.href = url; a.download = cardName();
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    setStatus($("cardStatus"), "Downloaded " + cardName(), "ok");
  }

  // System share menu (phones): the image goes straight to the app picked, including X
  async function shareCard() {
    if (!cardCanvas) return;
    const file = new File([await cardBlob()], cardName(), { type: "image/png" });
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], text: cardText() + (cardUrl() ? " " + cardUrl() : "") });
      else await navigator.share({ text: cardText(), url: cardUrl() || undefined });
    } catch (e) {
      if (e && e.name !== "AbortError") setStatus($("cardStatus"), "Couldn't open sharing here. Use Download instead.", "err");
    }
  }


  // Share to X. On phones with file sharing, the share menu attaches the image (pick X there).
  // Elsewhere X's post link can't carry an image, so the card is copied to the clipboard (or downloaded)
  // and X opens with the text filled in, ready for the image to be pasted.
  function shareToX() {
    if (!cardCanvas) return;
    const touch = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    if (touch && navigator.canShare && navigator.share) {
      const probe = new File([new Blob([""], { type: "image/png" })], "x.png", { type: "image/png" });
      if (navigator.canShare({ files: [probe] })) { shareCard(); return; }
    }
    const intent = "https://x.com/intent/post?text=" + encodeURIComponent(cardText()) + (cardUrl() ? "&url=" + encodeURIComponent(cardUrl()) : "");
    const win = window.open(intent, "_blank");   // opened straight away so pop-up blockers allow it
    if (win) win.opener = null;
    const st = $("cardStatus");
    setStatus(st, "Opening X...");
    const copied = navigator.clipboard && window.ClipboardItem
      ? navigator.clipboard.write([new ClipboardItem({ "image/png": cardBlob() })]).then(() => true, () => false)
      : Promise.resolve(false);
    copied.then(ok => {
      if (ok) setStatus(st, "Card copied. In the X post, paste it with Ctrl+V (Cmd+V on a Mac).", "ok");
      else { saveCard().then(() => setStatus(st, "Card downloaded as " + cardName() + ". Attach it to the X post with the image button.", "ok")); }
      if (!win) setStatus(st, st.textContent + " X didn't open (pop-up blocked?): allow pop-ups for this site and press Share to X again.", "err");
    });
  }


  // ---------- Run card (the picture to share) ----------
  // Built from the finished run. Checked against the stored best before onEnd updates it, so a record run gets the NEW BEST badge.
  function rememberRun(result) {
    const p = pilotInfo(S.pilot), z = T.zoneAt(result.meters), prevBest = readNum(BEST_KEY);
    S.lastRun = {
      portrait: pilotViews(p.id).front, color: pilotColor(p.id),
      username: S.name || "Pilot", pilotName: p.name,
      meters: result.meters, score: result.score,
      zoneIndex: z.index, zoneName: z.zone.name, loop: z.loop,
      durationMs: result.durationMs, stardust: result.stardust || 0, nearMisses: result.nearMisses || 0,
      newBest: result.score > prevBest && result.score > 0,
      url: /^https?:$/.test(location.protocol) ? location.host : null,
      rank: null,
      pin: myPin(),
    };
    $("cardBtn").style.display = result.score > 0 ? "" : "none";
    const hot = S.lastRun.newBest;   // a new best (the first run's too, as the high score screen): the moment to share
    $("cardBtn").classList.toggle("hot", hot);
    $("cardBtnLabel").innerHTML = hot ? '<span class="sb-long">Share your new best</span><span class="sb-short">Share best</span>' : "Share run";
    showEndBar(true);
  }
  function playAgain() {
    if (game.state !== "dead" || performance.now() - (S.crashedAt || 0) < 600) return;   // no accidental restarts
    closeCard();
    showEndBar(false);
    // A ranked run needs its run session from the server first; start as soon as it's settled
    S.autoStart = true;
    game.toReady();
  }

  // ---------- Pilot name ----------
  const NAME_RE = /^[A-Za-z][A-Za-z0-9_]{2,15}$/;
  // Connect the Adena wallet, then sign the server's one-time message: that proves the player owns the address,
  // without sending anything to the chain. The address is the pilot's identity, on the server and on Gno.land.
  let chainConf = null;
  const getConf = async () => chainConf || (chainConf = await apiCall("/config"));
  async function connectAdena() {
    // Works from the home chip (no extra page) and from the pilot panel's button
    if (S.connecting) return;
    const st = $("adenaStatus"), btn = $("adenaBtn"), chip = $("pilotChipText");
    const say = (t, kind) => { setStatus(st, t, kind); if (t) chip.textContent = t.length > 26 ? t.slice(0, 24) + "…" : t; };
    S.connecting = true; btn.disabled = true; $("pilotChip").disabled = true;
    try {
      const conf = await getConf();
      say("Opening Adena...");
      const { address } = await root.SkimWallet.connect(conf.chainId);
      say("Approve in Adena...");
      const c = await apiCall("/auth/challenge?address=" + encodeURIComponent(address));
      const proof = await root.SkimWallet.signMessage(address, c.message);
      say("Connecting...");
      const r = await apiCall("/auth/adena", { token: c.token, proof });
      S.token = r.token; store.set(TOKEN_KEY, r.token);
      S.address = r.address; store.set(ADDR_KEY, r.address);
      if (r.name) { S.name = r.name; store.set(NAME_KEY, r.name); } else { S.name = null; store.del(NAME_KEY); }
      if (r.best > 0) store.set(BEST_KEY, String(Math.max(readNum(BEST_KEY), r.best)));
      // New pilots get a name straight away (tap it later to change it)
      if (!S.name) await autoName(address);
      setStatus(st, "");
      await loadAccount();
      if ($("pilotPanel").classList.contains("show")) show("menuPanel");
    } catch (e) {
      const m = e.offline ? "The server isn't reachable from here. Connecting works on the deployed site." : e.message;
      setStatus(st, m, "err"); flashChip(/cancel/i.test(m) ? "Cancelled" : "Couldn't connect", m);
      console.warn("Connect failed:", e);
      // Show the reason on the home screen too (the status line lives in the pilot panel)
      let t = $("connectToast");
      if (!t) { t = document.createElement("div"); t.id = "connectToast"; t.style.cssText = "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);max-width:90vw;z-index:99;background:#2a1405;color:#ffe2b8;border:1px solid #ffb44d;border-radius:10px;padding:10px 14px;font:600 14px/1.4 system-ui,sans-serif"; document.body.appendChild(t); }
      t.textContent = "Couldn't connect: " + m; t.style.display = "block";
      clearTimeout(t._h); t._h = setTimeout(() => { t.style.display = "none"; }, 12000);
    }
    S.connecting = false; btn.disabled = false; $("pilotChip").disabled = false;
    refreshHome();
  }
  async function autoName(address) {
    const tail = address.slice(-4).toUpperCase();
    for (const name of ["Pilot_" + tail, "Pilot_" + tail + Math.floor(10 + Math.random() * 89), "Lark_" + Math.random().toString(36).slice(2, 8)]) {
      try {
        const r = await apiCall("/pilot", { name }, S.token);
        S.name = r.name; S.token = r.token; store.set(NAME_KEY, r.name); store.set(TOKEN_KEY, r.token);
        return;
      } catch (e) { if (e.status === 401 || e.offline) return; }
    }
  }
  function flashChip(text, title) {
    S.chipFlash = true; $("pilotChipText").textContent = text; $("pilotChip").title = title || "";
    setTimeout(() => { S.chipFlash = false; $("pilotChip").title = "Connect your Adena wallet"; refreshHome(); }, 2600);
  }

  // After a validated run the save starts by itself (Adena asks the player to approve); the button stays as a retry if they decline. One tap sends the server's signed ticket to the arcade realm from the player's own wallet.
  function offerChain(chain) {
    S.chainTicket = chain;
    const btn = $("chainBtn");
    btn.classList.remove("done");
    btn.disabled = false;
    $("chainBtnLabel").textContent = "Save on-chain";
    btn.style.display = "";
    if (S.address) saveOnChain();
  }
  async function saveOnChain() {
    const chain = S.chainTicket, btn = $("chainBtn");
    if (!chain || btn.disabled) return;
    btn.disabled = true;
    $("chainBtnLabel").textContent = "Confirm in Adena...";
    try {
      const conf = await getConf();
      const { address } = await root.SkimWallet.connect(conf.chainId);
      if (address !== S.address) throw new Error("Adena is on a different account than the one you signed in with.");
      // The first time, the pilot name goes on-chain too, in the same transaction
      const named = store.get(CHAIN_NAME_KEY) === address + ":" + S.name;
      let res;
      try { res = await root.SkimWallet.submitRun(address, chain, named || !S.name ? null : S.name); }
      catch (e) { if (!e.nameTaken) throw e; res = await root.SkimWallet.submitRun(address, chain, null); }
      if (S.name) store.set(CHAIN_NAME_KEY, address + ":" + S.name);
      if (S.chainTicket !== chain) return;
      btn.classList.add("done");
      $("chainBtnLabel").textContent = res.already ? "Already on-chain" : "Saved on-chain ✓";
      const page = conf.gnoweb && conf.realm ? conf.gnoweb.replace(/\/$/, "") + "/" + conf.realm.replace(/^gno\.land\//, "") : "";
      $("endHint").innerHTML = page ? 'On Gno.land: <a href="' + esc(page + ":pilot/" + address) + '" target="_blank" rel="noopener">your pilot card</a> · <a href="' + esc(page) + '" target="_blank" rel="noopener">on-chain Ranks</a>' : "";
    } catch (e) {
      if (S.chainTicket !== chain) return;
      btn.disabled = false;
      $("chainBtnLabel").textContent = "Save on-chain";
      $("endHint").textContent = "Not saved on-chain: " + e.message;
    }
  }
  // Loads the signed-in pilot's saved streak, streak lives and badges from the server
  async function loadAccount() {
    if (!S.token) return;
    try {
      const r = await apiCall("/quests", null, S.token);
      Demo.sync(r.rec);
      S.quests = Demo.view(); S.bankLives = Demo.lives();
      if (game && game.state === "ready") { game.configure({ bankLives: S.bankLives }); renderReady(); renderQuestStrip(); }
    } catch (e) { if (e.status === 401) { S.token = null; store.del(TOKEN_KEY); } }
  }
  function signOut() {
    S.token = null; S.name = null; S.address = null; store.del(TOKEN_KEY); store.del(NAME_KEY); store.del(ADDR_KEY);
    Demo.reset();   // the streak and lives stay on the account, not on a signed-out device
    S.quests = Demo.view(); S.bankLives = Demo.lives();
    refreshHome(); show("menuPanel");
  }
  function openPilotName() {
    show("pilotPanel");
    const signedIn = !!S.token;
    $("pilotTitle").textContent = signedIn ? "Pilot name" : "Connect your wallet";
    $("signInBlock").style.display = signedIn ? "none" : "";
    $("nameBlock").style.display = signedIn ? "" : "none";
    if (!signedIn) { setStatus($("adenaStatus"), ""); return; }
    $("walletAddr").textContent = S.address || "";
    $("pilotInput").value = S.name || "";
    setStatus($("pilotStatus"), S.name ? "You're flying as " + S.name + "." : "Connected. Now pick the name other pilots will see.");
    setTimeout(() => $("pilotInput").focus(), 50);
  }
  async function savePilotName() {
    const name = $("pilotInput").value.trim(), st = $("pilotStatus");
    if (!NAME_RE.test(name)) { setStatus(st, "Pilot names are 3 to 16 letters, numbers or underscores, starting with a letter.", "err"); return; }
    setStatus(st, "Saving...");
    $("pilotSave").disabled = true;
    try {
      const r = await apiCall("/pilot", { name }, S.token);
      S.name = r.name; S.token = r.token;
      store.set(NAME_KEY, r.name); store.set(TOKEN_KEY, r.token);
      if (r.best > 0) store.set(BEST_KEY, String(Math.max(readNum(BEST_KEY), r.best)));
      setStatus(st, "Saved. You're on the Ranks as " + r.name + ".", "ok");
      refreshHome();
      setTimeout(() => { if ($("pilotPanel").classList.contains("show")) show("menuPanel"); }, 900);
    } catch (e) {
      if (e.status === 401) { S.token = null; store.del(TOKEN_KEY); }
      setStatus(st, e.offline ? "The Ranks server isn't reachable from here, so a name can't be saved. It works on the deployed site." : e.message, "err");
    }
    $("pilotSave").disabled = false;
  }

  // ---------- Ranks ----------
  const fmtM = n => Number(n || 0).toLocaleString() + " pts";
  const faceCache = {};
  function pilotFace(id) {
    const img = document.createElement("img");
    img.className = "face"; img.alt = "";
    img.src = faceCache[id] || (faceCache[id] = dataUrl(pilotViews(PILOT_IDS().includes(id) ? id : PILOT_IDS()[0]).front));
    return img;
  }
  function entryNames(e) {
    return '<div class="who"><span class="nm">' + esc(e.username) + '</span></div><div class="chog">' + esc(PILOT_IDS().includes(e.pilot) ? pilotInfo(e.pilot).name : "CUSTOM PILOT") + "</div>";
  }
  function renderBoard(r) {
    const podium = $("lbPodium"), list = $("lbList"), mine = r.me && r.me.rank ? r.me.username : null;
    podium.innerHTML = ""; list.innerHTML = "";
    if (!r.entries.length) {
      list.innerHTML = '<div class="lb-empty"><div class="t">No pilots yet</div><p>Set a pilot name, fly a run and take the top spot.</p></div>';
      const b = document.createElement("button");
      b.textContent = "Fly";
      b.onclick = () => { show("menuPanel"); play(); };
      list.firstChild.appendChild(b);
      return;
    }
    // Podium in 2, 1, 3 order so first place stands in the middle
    [1, 0, 2].forEach(i => {
      const e = r.entries[i];
      if (!e) return;
      const d = document.createElement("div");
      d.className = "pod lb-entry r" + e.rank + (mine && e.username === mine ? " mine" : "");
      d.innerHTML = '<div class="medal">' + e.rank + "</div>";
      d.appendChild(pilotFace(e.pilot));
      d.insertAdjacentHTML("beforeend", entryNames(e) + '<div class="big">' + fmtM(e.points) + "</div>");
      podium.appendChild(d);
    });
    r.entries.slice(3).forEach(e => {
      const d = document.createElement("div");
      d.className = "lb-row lb-entry" + (mine && e.username === mine ? " mine" : "");
      d.innerHTML = '<div class="rk">' + e.rank + "</div>";
      d.appendChild(pilotFace(e.pilot));
      d.insertAdjacentHTML("beforeend", '<div class="names">' + entryNames(e) + '</div><div class="big">' + fmtM(e.points) + "</div>");
      list.appendChild(d);
    });
  }
  function renderMe(me) {
    const box = $("lbMe");
    box.innerHTML = "";
    const bar = document.createElement("div");
    bar.className = "bar";
    box.appendChild(bar);
    if (me && me.rank) {
      bar.innerHTML = '<span class="you">YOU</span><div class="rk">#' + me.rank + "</div>";
      bar.appendChild(pilotFace(me.pilot));
      bar.insertAdjacentHTML("beforeend", '<div class="names">' + entryNames(me) + '</div><div class="big">' + fmtM(me.points) + "</div>");
      return;
    }
    bar.innerHTML = '<span class="you">YOU</span><div class="names"><div class="who">' + esc(S.name || "No pilot name yet") + '</div><div class="hint">' +
      (S.name ? "Not ranked yet. Finish a run to get on the board." : "Set a pilot name to get on the board.") + "</div></div>";
    const b = document.createElement("button");
    b.textContent = S.name ? "Fly" : "Set name";
    b.onclick = S.name ? () => { show("menuPanel"); play(); } : openPilotName;
    bar.appendChild(b);
  }
  async function openLeaderboard() {
    show("lbPanel");
    $("lbSub").textContent = "ALL TIME · BEST SCORE";
    $("lbRule").textContent = "One entry per pilot: your best run. Runs are checked by the server (run time and distance), so only possible runs count.";
    const st = $("lbStatus");
    $("lbPodium").innerHTML = "";
    $("lbList").innerHTML = '<div class="lb-row skeleton"></div>'.repeat(4);
    st.textContent = ""; st.className = "lb-status";
    renderMe(null);
    try {
      let r = null;
      // Ranks come straight from the arcade realm on Gno.land; the server's board is only the fallback
      const conf = await getConf().catch(() => ({}));
      if (conf.onChain && conf.rpc && conf.realm) {
        try {
          const top = await root.SkimWallet.topPilots(conf.rpc, conf.realm, 100);
          const entry = (p) => ({ rank: p.rank, username: p.name || p.address.slice(0, 8) + "…" + p.address.slice(-4), pilot: p.pilot, points: p.points, meters: p.meters, address: p.address });
          const mine = top.find((p) => p.address === S.address);
          r = { entries: top.slice(0, 50).map(entry), me: mine ? entry(mine) : { rank: null, username: S.name }, chain: true };
        } catch (e) { r = null; }
      }
      if (!r) r = await apiCall("/leaderboard", null, S.token);
      $("lbSub").textContent = r.chain ? "ON GNO.LAND · BEST SCORE" : "ALL TIME · BEST SCORE";
      if (r.chain) $("lbRule").textContent = "Read live from Skimlark's realm on Gno.land. Every entry is a run the referee signed and the pilot's own wallet saved.";
      if (!$("lbPanel").classList.contains("show")) return;
      renderBoard(r);
      renderMe(r.me);
    } catch (e) {
      $("lbList").innerHTML = "";
      st.className = "lb-status err";
      st.textContent = e.offline ? "The Ranks server isn't reachable from here. It runs on the deployed site (see README)." : e.message;
    }
  }


  // ---------- Quests and the streak (kept on this device) ----------
  // Progress is worked out from finished runs (js/demo.js). During a run the page predicts completions from the
  // live run so it can celebrate straight away.
  const Q = root.SkimQuests;
  const G = d => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"/></svg>';
  const GLYPHS = { lock: G("M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3M12 14.5v2"), pin: G("M9 3h6l-1 6 4 3v2H6v-2l4-3zM12 14v7") };
  Object.keys(Q.GLYPH_PATHS).forEach(k => { GLYPHS[k] = G(Q.GLYPH_PATHS[k]); });
  const DIFF = { easy: "EASY", medium: "MEDIUM", hard: "HARD", weekly: "WEEKLY" };
  let questTimer = null, liveTimer = null, revealTimer = null, revealQueue = [];

  // A badge: the tier's frame shape in its metal, the quest's glyph in its difficulty colour. Not earned: a dim outline.
  function badgeIcon(b, tier, cls) {
    const t = Q.TIERS[tier];
    return '<span class="qbadge' + (t ? " on t-" + t.id : "") + (cls ? " " + cls : "") + '" style="--c:' + b.color + (t ? ";--m:" + t.metal : "") + '">' +
      '<svg viewBox="0 0 48 48" aria-hidden="true"><path class="fr" d="' + Q.SHAPE_PATHS[t ? t.shape : "circle"] + '"/>' +
      '<path class="gl" transform="translate(12 12)" d="' + Q.GLYPH_PATHS[b.glyph] + '"/></svg></span>';
  }
  const tierName = k => (Q.TIERS[k] ? Q.TIERS[k].name : "");
  const fmtClock = ms => { const t = Math.max(0, Math.floor(ms / 1000)); return Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0"); };
  const livesWord = n => n + " " + (n === 1 ? "life" : "lives");
  function fmtLeft(ms) {
    const m = Math.max(0, Math.floor(ms / 60000)), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60);
    return d ? d + "d " + h + "h" : h ? h + "h " + (m % 60) + "m" : (m % 60) + "m";
  }
  function fmtProgress(q) {
    const def = Q.ALL[q.id], unit = def.metric === "meters" ? " m" : "";
    if (def.metric === "zone") return q.done ? "Reached" : "Not yet";
    if (def.metric === "cleanSeconds" || def.metric === "flySeconds") return fmtClock(q.progress * 1000) + " / " + fmtClock(q.target * 1000);
    return q.progress.toLocaleString() + " / " + q.target.toLocaleString() + unit;
  }
  function questCard(q) {
    const pct = Math.round((q.progress / q.target) * 100);
    return '<div class="qcard d-' + q.difficulty + (q.done ? " done" : "") + '" style="--c:' + q.badge.color + '">' +
      badgeIcon(q.badge, q.badge.tier) +
      '<div class="qmain"><div class="qtop"><span class="qtitle">' + esc(q.title) + '</span><span class="qdiff">' + DIFF[q.difficulty] + "</span></div>" +
      '<div class="qdesc">' + esc(q.desc) + "</div>" +
      '<div class="qbar"><i style="width:' + (q.done ? 100 : pct) + '%"></i></div>' +
      '<div class="qprog">' + (q.done ? "Complete" + (q.badge.tier >= 0 ? " &middot; " + tierName(q.badge.tier) + " badge" : "") : fmtProgress(q)) + "</div></div></div>";
  }

  // Lines for the crash screen after a validated run
  function questLines(q) {
    if (!q) return [];
    const out = [];
    q.completed.forEach(id => { const d = Q.ALL[id]; if (d) out.push(["Quest complete: " + d.title, "good"]); });
    q.badges.forEach(u => out.push([(u.id === "streak" ? "Streak" : Q.badgeFor(u.id).name) + ": " + tierName(u.tier) + " badge", "good"]));
    if (q.streakDay) out.push(["Streak day " + q.streakDay + "!" + (q.livesEarned ? " +" + q.livesEarned + " streak " + (q.livesEarned === 1 ? "life" : "lives") + " banked" : ""), "good"]);
    else if (q.today === 3 && q.playMsToday < Q.STREAK_PLAY_MS) out.push(["Dailies done. Fly " + fmtClock(Q.STREAK_PLAY_MS - q.playMsToday) + " more today to count it for your streak", ""]);
    if (out.length) $("questBtn").classList.add("has-new");
    return out;
  }

  // ----- Loading, and today's quests on the ready and crash screens -----
  function renderQuestStrip() {
    const el = $("questStrip"), r = S.quests;
    const on = !!r && S.mode === "play" && game.state === "ready";   // after a crash the game over card shows them
    if (game.state === "dead") renderGoQuests();
    el.classList.toggle("show", on);
    if (!r) { el.innerHTML = ""; return; }
    const done = r.daily.filter(q => q.done).length;
    el.innerHTML = '<div class="qs-h">TODAY\'S QUESTS <b>' + done + "/3</b></div>" + r.daily.map(q =>
      '<div class="qs-row' + (q.done ? " done" : "") + '" style="--c:' + q.badge.color + '">' + badgeIcon(q.badge, q.done ? Math.max(0, q.badge.tier) : -1, "mini") +
      '<div class="qs-txt"><div class="qs-t">' + esc(q.title) + '</div><div class="qbar"><i style="width:' + (q.done ? 100 : Math.round((q.progress / q.target) * 100)) + '%"></i></div>' +
      '<div class="qs-p">' + (q.done ? "Complete" : fmtProgress(q)) + "</div></div></div>").join("") +
      '<div class="qs-streak' + (r.todayCounted ? " done" : r.streak ? " risk" : "") + '">' + GLYPHS.flame + "<span>" + r.streak + "-day streak &middot; " +
        (r.todayCounted ? "today counted" : (r.streak ? "ends in " + fmtLeft(r.dailyResetAt - r.serverTime) + " &middot; " : "") +
          fmtClock(Math.min(r.playMsToday, r.streakPlayMs)) + " / " + fmtClock(r.streakPlayMs) + " flown") + "</span></div>";
  }

  // ----- During a run: "Quest complete" as soon as the live run reaches a target -----
  function startLiveQuests() {
    clearInterval(liveTimer);
    S.liveDone = new Set();
    if (!S.quests || S.mode !== "play") return;
    liveTimer = setInterval(checkLiveQuests, 400);
  }
  function checkLiveQuests() {
    const live = game.live(), r = S.quests;
    if (!live || !r) return;
    const stats = Q.runStats(live);
    const dailiesNow = r.daily.filter(q => q.done || S.liveDone.has(q.id)).length - r.daily.filter(q => q.done).length;
    r.daily.concat([r.weekly]).forEach(q => {
      const def = Q.ALL[q.id];
      if (q.done || S.liveDone.has(q.id) || def.metric === "runs") return;   // a run counts once it ends
      const v = def.metric === "dailies" ? q.progress + dailiesNow : def.scope === "run" ? stats[def.metric] : q.progress + stats[def.metric];
      if (v >= q.target) { S.liveDone.add(q.id); questToast(q); }
    });
  }
  function questToast(q) {
    const el = $("questToast");
    el.style.setProperty("--c", q.badge.color);
    el.innerHTML = badgeIcon(q.badge, Math.max(0, q.badge.tier), "mini") + '<div><div class="qt-k">QUEST COMPLETE</div><div class="qt-n">' + esc(q.title) + "</div></div>";
    el.classList.remove("show"); void el.offsetWidth; el.classList.add("show");
    sfx("quest");
  }
  function sfx(name) { if (root.SkimAudio) root.SkimAudio.play(name); }

  // ----- After the run: each new badge or tier is revealed in turn -----
  function revealBadges(list) {
    revealQueue = revealQueue.concat(list);
    if (!revealTimer) nextReveal();
  }
  function nextReveal() {
    if ($("hsScreen").classList.contains("show")) { revealTimer = setTimeout(nextReveal, 300); return; }   // after the high score screen
    const el = $("badgeReveal"), u = revealQueue.shift();
    if (!u || game.state !== "dead") { el.classList.remove("show"); revealTimer = null; revealQueue = []; return; }
    if (u.lives) {   // streak lives milestone: a big heart
      el.style.setProperty("--c", "#ff7a3d"); el.style.setProperty("--m", "#ffb27a");
      el.innerHTML = '<div class="br-ring"></div><div class="br-heart">' + G(HEART) + "<b>+" + u.lives + "</b></div>" +
        '<div class="br-k">DAY ' + u.day + ' STREAK</div><div class="br-n">+' + u.lives + " STREAK " + (u.lives === 1 ? "LIFE" : "LIVES") + "</div>";
      el.classList.remove("show"); void el.offsetWidth; el.classList.add("show");
      sfx("newBest");
      revealTimer = setTimeout(nextReveal, 2600);
      return;
    }
    const b = Q.badgeFor(u.id);
    el.style.setProperty("--c", b.color);
    el.style.setProperty("--m", Q.TIERS[u.tier].metal);
    el.innerHTML = '<div class="br-ring"></div>' + badgeIcon(b, u.tier, "big") +
      '<div class="br-k">' + (u.tier === 0 ? "NEW BADGE" : tierName(u.tier).toUpperCase() + " BADGE") + '</div><div class="br-n">' + esc(b.name) + "</div>";
    el.classList.remove("show"); void el.offsetWidth; el.classList.add("show");
    sfx("badge");
    revealTimer = setTimeout(nextReveal, 2600);
  }
  function stopReveal() { clearTimeout(revealTimer); revealTimer = null; revealQueue = []; $("badgeReveal").classList.remove("show"); }

  // ----- The Quests panel -----
  function openQuests() {
    show("questPanel");
    $("questBtn").classList.remove("has-new");
    const st = $("questStatus");
    st.textContent = ""; st.className = "lb-status";
    S.quests = Demo.view();
    renderQuests(S.quests);
  }

  // ----- Streak card: a flame that grows with the streak, the road to the next streak lives, banked hearts -----
  const HEART = "M12 21s-7-4.5-9.5-9A5.5 5.5 0 0 1 12 6a5.5 5.5 0 0 1 9.5 6c-2.5 4.5-9.5 9-9.5 9z";
  const FLAME_BIG = "M24 4c1 8 10 12 10 22a10 10 0 0 1-20 0c0-6 4-9 4-13 2.4 2 4 4.4 4 7 3-5 2-11 2-16z";
  const FLAME_CORE = "M24 24c.5 3 4 5 4 9a4 4 0 0 1-8 0c0-2.5 1.5-3.5 1.5-5 1 .8 1.6 1.7 1.6 2.7.9-1.7.9-4 .9-6.7z";
  // Flame stages: grows at 7 days, burns hotter at 14, turns blue at 30. Grey when the streak is at risk or not started.
  const flameStage = n => (n >= 30 ? "f4" : n >= 14 ? "f3" : n >= 7 ? "f2" : n >= 1 ? "f1" : "f0");
  function bigFlame(n, risk) {
    return '<div class="sflame ' + flameStage(n) + (risk ? " risk" : "") + '"><svg viewBox="0 0 48 48" aria-hidden="true"><path class="fo" d="' + FLAME_BIG +
      '"/><path class="fi" d="' + FLAME_CORE + '"/></svg></div>';
  }
  function hearts(n, max) {
    const shown = Math.min(n, max || 6);
    return '<span class="hearts">' + Array.from({ length: shown }, () => G(HEART)).join("") + (n > shown ? '<b class="hx">+' + (n - shown) + "</b>" : "") + "</span>";
  }
  // The current 3-day block of the streak (days 1-3, 4-6 ...), with today and the reward box at its end
  function streakRoad(r) {
    const n = r.streak, counted = r.todayCounted;
    const B = Q.STREAK_BLOCK, start = counted && n > 0 && n % B === 0 ? n - B : B * Math.floor(n / B);
    let out = "";
    for (let d = start + 1; d <= start + B; d++) {
      const lit = d <= n, today = counted ? d === n : d === n + 1, reward = d === start + B;
      const lives = Q.streakLives(d);
      out += '<div class="rd' + (lit ? " lit" : "") + (today ? " today" : "") + (reward ? " reward" : "") + '">' +
        (reward ? '<div class="rd-gift">' + G(HEART) + "<b>+" + lives + "</b></div>" : G(Q.GLYPH_PATHS.flame)) +
        '<span class="rd-d">' + (today ? "TODAY" : "DAY " + d) + "</span></div>";
    }
    return '<div class="road">' + out + "</div>";
  }
  function streakCard(r) {
    const n = r.streak, risk = n > 0 && !r.todayCounted, doneToday = r.daily.filter(q => q.done).length;
    const status = r.todayCounted ? "Today counts. Come back tomorrow to keep it going."
      : risk ? 'Streak ends in <b id="qsRisk">' + fmtLeft(r.dailyResetAt - r.serverTime) + "</b>. Finish today to keep it."
      : "Finish 3 dailies and fly 4 minutes today to start your streak.";
    return '<div class="qstreak' + (n ? " on" : "") + (risk ? " at-risk" : "") + '">' +
      '<div class="qs-hero">' + bigFlame(n, risk || !n) +
        '<div class="qs-mid"><div class="qs-big">' + n + '<span>DAY STREAK</span></div><div class="qs-d">' + status + "</div></div>" +
        '<div class="qs-best"><span>BEST</span><b>' + r.bestStreak + "</b><span>DAYS</span></div></div>" +
      '<div class="qs-req"><div class="qr' + (doneToday === 3 ? " ok" : "") + '"><span>Dailies</span><b>' + doneToday + " / 3</b>" +
          '<i style="width:' + Math.round((doneToday / 3) * 100) + '%"></i></div>' +
        '<div class="qr' + (r.playMsToday >= r.streakPlayMs ? " ok" : "") + '"><span>Flown today</span><b>' + fmtClock(Math.min(r.playMsToday, r.streakPlayMs)) + " / " + fmtClock(r.streakPlayMs) + "</b>" +
          '<i style="width:' + Math.min(100, Math.round((r.playMsToday / r.streakPlayMs) * 100)) + '%"></i></div></div>' +
      streakRoad(r) +
      '<div class="qs-lives" title="Every 3 days in a row banks streak lives: 3 days +1, 6 days +2, 9 days +3, and so on. They are saved to your account and used after your Stardust lives.">' +
        '<div class="ql-h">STREAK LIVES</div>' + (r.bankLives ? hearts(r.bankLives) : '<span class="ql-none">None banked yet</span>') +
        '<div class="ql-next">Next: ' + G(HEART) + "<b>+" + r.nextLives.lives + "</b> at day " + r.nextLives.at + "</div></div>" +
      (r.nextStreakBadge ? '<div class="qs-d qs-badge-next">Streak badge: next tier at ' + r.nextStreakBadge + " days in a row.</div>" : "") +
    "</div>";
  }

  function renderQuests(r) {
    const skew = r.serverTime - Date.now();
    const doneToday = r.daily.filter(q => q.done).length;
    const mine = {};
    r.badges.forEach(b => { mine[b.id] = b; });
    const all = Q.allBadges().sort((a, b) => (a.id === "streak" ? -1 : b.id === "streak" ? 1 : 0));
    $("questBody").innerHTML = streakCard(r) +
      '<div class="qhead"><span>DAILY</span><span class="qreset" id="qResetDay"></span></div>' +
      r.daily.map(questCard).join("") +
      '<div class="qhead"><span>WEEKLY</span><span class="qreset" id="qResetWeek"></span></div>' +
      questCard(r.weekly) +
      '<div class="qhead"><span>BADGES</span><span class="qreset">' + r.badges.length + " / " + all.length + "</span></div>" +
      '<div class="qtiers">' + Q.TIERS.map((t, k) => badgeIcon({ color: "#a9b1c2", glyph: "star" }, k, "mini") + "<span>" + t.name + "</span>").join("") + "</div>" +
      '<div class="qbadges">' + all.map(b => '<button class="qb' + (mine[b.id] ? " on" : "") + (r.pin === b.id ? " pinned" : "") + '" data-id="' + b.id + '" title="' + esc(b.name) + '">' +
        badgeIcon(b, mine[b.id] ? mine[b.id].tier : -1) + (r.pin === b.id ? '<span class="qpin">' + GLYPHS.pin + "</span>" : "") + "</button>").join("") + "</div>" +
      '<div class="qbinfo" id="qbInfo">Tap a badge to see how to earn it and how rare it is.</div>' +
      '<p class="lb-rule">Quests and badges are kept on this device. Dailies reset at 00:00 UTC, the weekly quest on Monday. Badges level up: Bronze, Silver, Gold, Platinum.</p>';
    [...document.querySelectorAll("#questBody .qb")].forEach(el => { el.onclick = () => badgeInfo(r, el.dataset.id); });
    const tick = () => {
      const now = Date.now() + skew;
      if (now >= r.dailyResetAt) { openQuests(); return; }
      if ($("qsRisk")) $("qsRisk").textContent = fmtLeft(r.dailyResetAt - now);
      $("qResetDay").textContent = "New quests in " + fmtLeft(r.dailyResetAt - now);
      $("qResetWeek").textContent = "Resets in " + fmtLeft(r.weeklyResetAt - now);
    };
    clearInterval(questTimer);
    tick();
    questTimer = setInterval(tick, 30000);
  }

  function badgeInfo(r, id) {
    const b = r.badges.find(x => x.id === id) || Object.assign(Q.badgeFor(id), { tier: -1, count: 0, best: 0 });
    const streak = id === "streak", steps = Q.tierSteps(id);
    const have = streak ? b.best : b.count, k = b.tier + 1;
    const next = k < steps.length ? "Next: " + Q.TIERS[k].name + " at " + steps[k] + (streak ? " days in a row (best " + have + ")" : " completions (" + have + "/" + steps[k] + ")") : "Top tier reached";
    const pct = r.rarity[id] || 0;
    const rare = !r.players ? "" : pct > 0 ? "Earned by " + (pct < 1 ? "<1" : Math.round(pct)) + "% of pilots &middot; " + Q.rarity(pct) : "No pilot has earned this yet";
    $("qbInfo").innerHTML = '<div class="qi-top">' + badgeIcon(b, b.tier) + '<div><b>' + esc(b.name) + "</b>" +
      (b.tier >= 0 ? ' <span class="qi-tier" style="--m:' + Q.TIERS[b.tier].metal + '">' + tierName(b.tier).toUpperCase() + "</span>" : ' <span class="qi-lock">NOT EARNED</span>') +
      '<div class="qi-d">' + esc(b.desc) + "</div><div class=\"qi-d\">" + next + "</div>" + (rare ? '<div class="qi-r">' + rare + "</div>" : "") + "</div></div>";
    if (b.tier >= 0) {
      const btn = document.createElement("button");
      btn.className = "ghost qi-pin";
      btn.textContent = r.pin === id ? "Unpin this badge" : "Pin this badge";
      btn.onclick = async () => {
        btn.disabled = true;
        try {
          const want = r.pin === id ? null : id;
          const out = { pin: Demo.setPin(want) };
          if (S.token) apiCall("/quests/pin", { badge: want }, S.token).catch(() => null);
          r.pin = out.pin;
          renderQuests(r);
          badgeInfo(r, id);
        } catch (e) { btn.disabled = false; btn.textContent = e.message; }
      };
      $("qbInfo").appendChild(btn);
    }
  }
  // The pinned badge with its tier, for the leaderboard and the run card
  function myPin() {
    const r = S.quests, b = r && r.pin && r.badges.find(x => x.id === r.pin);
    return b ? { id: b.id, tier: b.tier } : null;
  }

  root.SkimUI = { start, _state: S, _game: () => game };
})(window);
