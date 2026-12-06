/*
 * Quests, badges and the daily streak (same rules as js/quests.js). This is the device's copy: a signed-in pilot's
 * real record lives on the server (saved to their account) and replaces this copy with sync(). Without an account
 * the copy stays on this device. A new player starts from zero: no streak, no streak lives, no badges.
 */
(function (root) {
  const Q = root.SkimQuests;

  const KEY = "skimlarkDemo", VERSION = 2;
  // A fresh start
  function seed() {
    return { v: VERSION, quest: null, badges: null, streak: null, log: null, lives: 0, pin: null };
  }
  function load() {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
    return s && typeof s === "object" && s.v === VERSION ? s : seed();
  }
  function save(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} }

  // The Quests screen
  function view() { const s = load(); return Q.questView(s, Date.now(), { pin: s.pin }); }
  // A finished run: spends the streak lives it used, then applies quests. Returns what it earned.
  function finish(result) {
    const s = load();
    s.lives = Math.max(0, (s.lives || 0) - (result.bankLivesUsed || 0));
    const out = Q.progressRun(s, Q.runStats(result), Date.now());
    save(Object.assign(out.rec, { pin: s.pin, v: VERSION }));
    return out.result;
  }
  function lives() { return load().lives || 0; }
  function setPin(id) {
    const s = load();
    if (id != null && Q.tierIndex(id, s.badges && s.badges[id]) < 0) throw new Error("You haven't earned that badge yet");
    s.pin = id;
    save(s);
    return s.pin;
  }
  function pin() { const s = load(); return s.pin && Q.tierIndex(s.pin, s.badges && s.badges[s.pin]) >= 0 ? s.pin : null; }
  // The account's saved record (from the server) replaces the device copy
  function sync(rec) { if (rec && typeof rec === "object") save(Object.assign(seed(), rec, { v: VERSION })); }
  function reset() { try { localStorage.removeItem(KEY); } catch (e) {} }

  root.SkimDemo = { view, finish, lives, setPin, pin, reset, sync };
})(window);
