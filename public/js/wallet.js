/*
 * Adena wallet (Gno.land) for Skimlark: connect, sign in, and save runs to the on-chain Ranks.
 *  - Sign in: Adena signs a one-time message from the server (SignArbitrary). Nothing is sent to the chain and it costs nothing.
 *  - Save on-chain: after a run the server hands back a signed ticket; the player sends it to the arcade realm with
 *    DoContract (SubmitRun). The realm checks the ticket's signature itself.
 */
(function (root) {
  const GAS_WANTED = 10000000;     // generous ceiling; only the gas actually used is charged
  const GAS_FEE = 1000000;         // ugnot (1 GNOT); the testnet faucet covers many runs

  const ok = (r) => r && (r.status === "success" || r.code === 0 || /SUCCESS|ALREADY_CONNECTED/.test(String(r.type || "")));
  const why = (r, fallback) => {
    const t = String((r && (r.type || r.message)) || "");
    if (/REJECT/i.test(t)) return "You cancelled it in Adena.";
    if (/LOCK/i.test(t)) return "Unlock Adena and try again.";
    if (/NOT_CONNECTED|UNAUTHORIZED|UNRESOLVED/i.test(t)) return "Adena isn't connected to this site yet. Try again and approve the connection.";
    return (r && r.message) || fallback;
  };

  // Adena injects window.adena shortly after the page loads
  async function adena(waitMs = 1500) {
    for (let t = 0; !root.adena && t < waitMs; t += 100) await new Promise((r) => setTimeout(r, 100));
    return root.adena || null;
  }

  async function installed() { return !!(await adena()); }

  // Connects the wallet and makes sure it is on the game's network. Returns { address, chainId }.
  async function connect(chainId) {
    const a = await adena();
    if (!a) throw new Error("Adena isn't installed. Get it from adena.app, then reload this page.");
    const est = await a.AddEstablish("Skimlark");
    if (!ok(est)) { console.warn("Adena AddEstablish", est); throw new Error(why(est, "Adena didn't connect.") + (est && est.type ? " (Adena: " + est.type + ")" : "")); }
    let acc = await a.GetAccount();
    if (!ok(acc) || !acc.data || !acc.data.address) throw new Error(why(acc, "Couldn't read your Adena account."));
    let current = acc.data.chainId;
    if (a.GetNetwork) { const n = await a.GetNetwork().catch(() => null); if (n && n.data && n.data.chainId) current = n.data.chainId; }
    if (chainId && current && current !== chainId) {
      const sw = a.SwitchNetwork ? await a.SwitchNetwork(chainId).catch(() => null) : null;
      if (!ok(sw)) { console.warn("Adena SwitchNetwork", chainId, "from", current, sw); throw new Error("Adena is on network \"" + current + "\", the game needs \"" + chainId + "\". Switch networks in Adena, then try again." + (sw && (sw.type || sw.message) ? " (Adena: " + (sw.type || sw.message) + ")" : "")); }
      acc = await a.GetAccount();
    }
    return { address: acc.data.address, chainId };
  }

  // Proves the player owns `address` by signing the server's challenge text. Returns the proof for /api/auth/adena.
  async function signMessage(address, message) {
    const a = await adena();
    if (!a) throw new Error("Adena isn't installed.");
    if (!a.SignArbitrary) throw new Error("Your Adena version can't sign in yet. Update Adena and try again.");
    const r = await a.SignArbitrary({ signer: address, data: message, purpose: "auth/SignIn" });   // purpose: required by current Adena, ignored by older ones
    if (!ok(r) || !r.data) throw new Error(why(r, "Adena didn't sign."));
    return r.data;
  }

  // Sends the run to the arcade realm. `name` (optional) also sets the pilot name on-chain in the same transaction.
  async function submitRun(address, chain, name) {
    const a = await adena();
    if (!a) throw new Error("Adena isn't installed.");
    const call = (func, args) => ({ type: "/vm.m_call", value: { caller: address, send: "", pkg_path: chain.realm, func, args } });
    const messages = [call("SubmitRun", [chain.ticket, chain.sig])];
    if (name) messages.unshift(call("SetName", [name]));
    const r = await a.DoContract({ messages, gasFee: GAS_FEE, gasWanted: GAS_WANTED, memo: "Skimlark run" });
    if (!ok(r)) {
      const text = String((r && r.message) || "") + " " + JSON.stringify((r && r.data) || "");
      if (/already submitted/.test(text)) return { hash: null, already: true };
      if (/name is taken/.test(text)) { const e = new Error("name taken"); e.nameTaken = true; throw e; }
      if (/insufficient|funds/i.test(text)) throw new Error("Not enough GNOT for the fee. Get test GNOT at faucet.gno.land.");
      throw new Error(why(r, "The transaction didn't go through."));
    }
    return { hash: (r.data && (r.data.hash || r.data.txHash)) || null };
  }

  // Read-only realm query over the chain's RPC (no wallet, no fee). Returns the Gno value as text, e.g. a string's contents.
  async function query(rpc, expr) {
    const b64 = btoa(unescape(encodeURIComponent(expr)));
    const res = await fetch(rpc, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "abci_query", params: { path: "vm/qeval", data: b64 } }) });
    const j = await res.json(), rb = j && j.result && j.result.response && j.result.response.ResponseBase;
    if (!rb || rb.Error) throw new Error("The chain query failed" + (rb && rb.Log ? ": " + rb.Log : ""));
    const out = decodeURIComponent(escape(atob(rb.Data || "")));
    const m = /^\(("(?:[^"\\]|\\.)*") string\)$/s.exec(out.trim());
    return m ? JSON.parse(m[1]) : out;
  }
  // The realm's Ranks: [{rank, address, name, pilot, points, meters}]
  async function topPilots(rpc, realm, n) {
    const text = await query(rpc, realm + ".Top(" + (n | 0) + ")");
    return text.split("\n").filter(Boolean).map((l) => {
      const [rank, address, name, pilot, points, meters] = l.split("|");
      return { rank: +rank, address, name, pilot, points: +points, meters: +meters };
    });
  }

  root.SkimWallet = { installed, connect, signMessage, submitRun, query, topPilots };
})(typeof self !== "undefined" ? self : this);
