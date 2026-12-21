(() => {
  if (window.__vc) return;
  window.__vc = true;

  const FILES = "abcdefgh";
  const TYPEW = { p: "p", pawn: "p", n: "n", knight: "n", b: "b", bishop: "b",
                  r: "r", rook: "r", q: "q", queen: "q", k: "k", king: "k" };
  const DEF = { enabled: true, auto: true, autoMove: true, elo: 2000, depth: 0, showArrow: true,
                showEval: true, showPanel: true, onlyMyTurn: true, moveDelayMin: 2000, moveDelayMax: 4000,
                badMoves: true, badEveryMin: 5, badEveryMax: 10, badCountMin: 1, badCountMax: 2,
                serverUrl: "https://chewing-nucleus-existing.ngrok-free.dev",
                token: "" };

  const SETTLE_MS = 420;
  const TICK_MS = 130;

  let S = { ...DEF };
  let board = null, overlay = null, svg = null, panel = null, evalbar = null;
  let prevMap = null, prevFen = "", reqId = 0, result = null;
  const st = { turn: "w", rights: "KQkq", ep: "-" };
  const cache = new Map();
  const LOG = [];
  let panelPos = null, pingTimer = null, retryTimer = null, lastBoardWarn = 0, dumped = false;
  let lastSig = "", lastSigAt = 0, analyzedSig = "", pointerDown = false;
  let autoMoving = false, moveTimer = null, lastPlayed = "";
  let evalCurrent = 0.5, evalTarget = 0.5, evalFrame = 0;
  let badRemaining = 0, movesSinceBad = 0, nextBadAt = randInt(5, 10), planned = null;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  function randInt(a, b) { return a + Math.floor(Math.random() * (b - a + 1)); }
  function badEveryRange() {
    const lo = Math.max(1, Number(S.badEveryMin) || 5);
    const hi = Math.max(lo, Number(S.badEveryMax) || 10);
    return randInt(lo, hi);
  }
  function badCountRange() {
    const lo = Math.max(1, Number(S.badCountMin) || 1);
    const hi = Math.max(lo, Number(S.badCountMax) || 2);
    return randInt(lo, hi);
  }

  function log(msg) {
    const line = `${new Date().toLocaleTimeString()} ${msg}`;
    LOG.push(line);
    if (LOG.length > 200) LOG.shift();
    console.log("[VodkaCheats]", msg);
    const box = panel && panel.querySelector(".logbox");
    if (box) { box.textContent = LOG.slice(-25).join("\n"); box.scrollTop = box.scrollHeight; }
  }

  function syncLock() {
    if (!panel) return;
    const b = panel.querySelector(".lock");
    if (b) chrome.storage.local.get({ vcGateAuthed: false }, (v) => b.classList.toggle("on", !!v.vcGateAuthed));
  }

  function allElements(root, out = []) {
    if (!root) return out;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    let n;
    while ((n = walker.nextNode())) {
      out.push(n);
      if (n.shadowRoot) allElements(n.shadowRoot, out);
    }
    return out;
  }

  const isUnlocked = () => !!window.__vcGateUnlocked;

  window.addEventListener("vc-gate-change", (e) => {
    if (e.detail && e.detail.unlocked) {
      if (S.showPanel) buildPanel();
      render();
    } else {
      clear();
    }
  });

  chrome.storage.local.get(null, (v) => {
    S = { ...DEF, ...v };
    panelPos = v.panelPos || null;
    if (S.showPanel && isUnlocked()) buildPanel();
    log(`loaded elo=${S.elo} server=${S.serverUrl || "(unset)"} token=${S.token ? "set" : "MISSING"} autoplay=${S.autoMove} badmoves=${S.badMoves}`);
  });

  chrome.storage.onChanged.addListener((ch, a) => {
    if (a !== "local") return;
    let redo = false;
    for (const [k, v] of Object.entries(ch)) {
      if (k === "vcGateAuthed" || k === "vcGateUser") { if (k === "vcGateAuthed") syncLock(); continue; }
      if (k === "panelPos") { panelPos = v.newValue; placePanel(); continue; }
      S[k] = v.newValue;
      if (["elo", "depth", "enabled", "token", "serverUrl", "onlyMyTurn", "autoMove", "badMoves"].includes(k)) redo = true;
      if (k === "showPanel") {
        if (v.newValue && isUnlocked()) buildPanel();
        else if (!v.newValue) { panel && panel.remove(); panel = null; }
      }
    }
    if (redo && isUnlocked()) forceAnalyze();
    else render();
    if (panel) syncPanel();
  });

  chrome.runtime.onMessage.addListener((m) => {
    if (m.type === "analyze-now") forceAnalyze();
  });

  /* ---------- board ---------- */
  function findBoard() {
    for (const el of allElements(document.documentElement)) {
      const t = el.tagName && el.tagName.toLowerCase();
      if (t === "wc-chess-board" || t === "chess-board") return el;
    }
    return null;
  }

  setInterval(() => {
    if (!S.enabled) {
      if (board) { board = null; clear(); log("disabled"); }
      return;
    }
    const b = findBoard();
    if (b === board) return;
    board = b;
    if (!board) return;
    log(`board found <${board.tagName.toLowerCase()}> shadow=${!!board.shadowRoot}`);
    ensureOverlay();
    board.addEventListener("pointerdown", () => { pointerDown = true; }, true);
    addEventListener("pointerup", () => {
      pointerDown = false;
      lastSigAt = Date.now();
      lastSig = "";
    }, true);
    prevMap = null; st.turn = "w"; st.rights = "KQkq"; st.ep = "-";
    lastSig = ""; analyzedSig = ""; dumped = false;
    badRemaining = 0; movesSinceBad = 0; nextBadAt = badEveryRange();
    updateColorLabel();
  }, 400);

  setInterval(() => {
    if (S.enabled && !board && Date.now() - lastBoardWarn > 10000) {
      lastBoardWarn = Date.now();
      log("no board element on this page yet");
    }
  }, 10000);

  addEventListener("scroll", render, true);
  addEventListener("resize", render);
  addEventListener("keydown", (e) => {
    if (!e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === "a") { e.preventDefault(); forceAnalyze(); }
    if (k === "h") { e.preventDefault(); panel && panel.classList.toggle("min"); }
    if (k === "m") { e.preventDefault(); chrome.storage.local.set({ autoMove: !S.autoMove }); }
    if (k === "b") { e.preventDefault(); chrome.storage.local.set({ badMoves: !S.badMoves }); }
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      S.elo = Math.max(800, Math.min(3650, S.elo + (e.key === "ArrowRight" ? 100 : -100)));
      chrome.storage.local.set({ elo: S.elo });
      forceAnalyze();
    }
  });

  const alg = (f, r) => FILES[f] + (r + 1);
  const unalg = (s) => [FILES.indexOf(s[0]), +s[1] - 1];

  function isFlipped() {
    let el = board;
    for (let i = 0; i < 8 && el; i++, el = el.parentElement || el.host || null) {
      if (el.classList && el.classList.contains("flipped")) return true;
      if (el.getAttribute && el.getAttribute("data-flipped") === "true") return true;
    }
    return false;
  }

  function myColor() {
    return isFlipped() ? "b" : "w";
  }

  function isDragging() {
    if (!board) return false;
    if (pointerDown) return true;
    if (board.classList.contains("dragging")) return true;
    return !!board.querySelector(".dragging, .drag, .piece-drag");
  }

  function updateColorLabel() {
    if (!panel) return;
    const el = panel.querySelector(".me");
    if (!el) return;
    const c = myColor();
    el.textContent = c === "w" ? "playing white" : "playing black";
    el.className = "me " + c;
  }

  function classify(el) {
    const list = [...el.classList].map((c) => c.toLowerCase());

    for (const c of list) {
      const m = /^(white|black|w|b)[-_]?(pawn|knight|bishop|rook|queen|king|p|n|b|r|q|k)$/
        .exec(c.replace(/\s+/g, ""));
      if (m) return { color: m[1][0] === "w" ? "w" : "b", type: TYPEW[m[2]] };
    }

    const dp = (el.getAttribute && (el.getAttribute("data-piece") || "")) || "";
    if (dp) {
      const m = /^([wb])?([pnbrqk])$/i.exec(dp.trim());
      if (m) {
        let color = m[1] && m[1].toLowerCase();
        if (!color) {
          const dc = (el.getAttribute("data-color") || "").toLowerCase();
          color = dc.startsWith("w") ? "w" : dc.startsWith("b") ? "b" : null;
        }
        if (color) return { color, type: m[2].toLowerCase() };
      }
    }

    const color = list.includes("w") || list.includes("white") ? "w"
                : list.includes("b") || list.includes("black") ? "b" : null;
    if (!color) return null;
    const rest = list.filter((c) => !["w", "b", "white", "black", "piece"].includes(c));
    const type = rest.find((c) => c.length === 1 && "pnbrqk".includes(c))
              || TYPEW[rest.find((c) => TYPEW[c])];
    return type ? { color, type } : null;
  }

  function snapshot() {
    if (!board) return null;
    const rect = board.getBoundingClientRect();
    if (!rect.width) return null;
    const sqSize = rect.width / 8;
    const flip = isFlipped();
    const map = {};

    for (const el of allElements(board)) {
      if (el === board || !el.classList || !el.classList.length) continue;
      const info = classify(el);
      if (!info) continue;
      const r = el.getBoundingClientRect();
      if (!r.width) continue;
      if (r.width > sqSize * 1.9 || r.height > sqSize * 1.9) continue;
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const col = Math.floor((cx - rect.left) / sqSize);
      const row = Math.floor((cy - rect.top) / sqSize);
      if (col < 0 || col > 7 || row < 0 || row > 7) continue;
      const f = flip ? 7 - col : col;
      const rk = flip ? row : 7 - row;
      const sq = alg(f, rk);
      if (!map[sq]) map[sq] = info.color === "w" ? info.type.toUpperCase() : info.type;
    }
    return map;
  }

  const sigOf = (map) => FILES.length + Object.keys(map).sort()
    .map((s) => s + map[s]).join("") + myColor();

  /* the turn comes from the page, never from diffing */
  function turnFromBoard(map) {
    let el = board;
    for (let i = 0; i < 6 && el; i++, el = el.parentElement) {
      const p = el.getAttribute && (el.getAttribute("data-ply") || el.getAttribute("data-movecount"));
      if (p && /^\d+$/.test(p)) return +p % 2 === 0 ? "w" : "b";
    }

    const nodes = document.querySelectorAll(
      ".move-list .node, wc-move-list .node, .play-controller-moves .node, .move-list-wrapper .node");
    if (nodes.length) return nodes.length % 2 === 0 ? "w" : "b";

    const hl = board.querySelector(".highlight")
      || (board.shadowRoot && board.shadowRoot.querySelector(".highlight"));
    if (hl) {
      const sq = [...hl.classList].find((c) => /^square-[1-8][1-8]$/.test(c));
      if (sq) {
        const p = map[alg(+sq.slice(7)[0] - 1, +sq.slice(7)[1] - 1)];
        if (p) return p === p.toUpperCase() ? "b" : "w";
      }
    }
    return st.turn || "w";
  }

  function buildFen(map) {
    const rows = [];
    for (let r = 7; r >= 0; r--) {
      let row = "", gap = 0;
      for (let f = 0; f < 8; f++) {
        const p = map[alg(f, r)];
        if (p) { if (gap) { row += gap; gap = 0; } row += p; } else gap++;
      }
      if (gap) row += gap;
      rows.push(row);
    }
    return `${rows.join("/")} ${st.turn} ${st.rights || "-"} ${st.ep} 0 1`;
  }

  function detectMove(a, b) {
    const from = [], to = [];
    for (const s in a) if (a[s] !== b[s]) from.push(s);
    for (const s in b) if (b[s] !== a[s]) to.push(s);
    if (from.length === 1 && to.length === 1) return { from: from[0], to: to[0], piece: b[to[0]] };
    const kf = from.find((s) => a[s] && a[s].toLowerCase() === "k");
    if (kf) {
      const kt = to.find((s) => b[s] && b[s].toLowerCase() === "k");
      if (kt) return { from: kf, to: kt, piece: b[kt] };
    }
    return null;
  }

  function updateState(map) {
    if (!prevMap) {
      let r = "";
      if (map.e1 === "K" && map.h1 === "R") r += "K";
      if (map.e1 === "K" && map.a1 === "R") r += "Q";
      if (map.e8 === "k" && map.h8 === "r") r += "k";
      if (map.e8 === "k" && map.a8 === "r") r += "q";
      st.rights = r || "-";
      st.turn = turnFromBoard(map);
      prevMap = map;
      return;
    }

    const next = turnFromBoard(map);
    const moved = next !== st.turn;

    // only trust rights/en-passant when a real move actually happened
    if (moved) {
      const mv = detectMove(prevMap, map);
      st.ep = "-";
      if (mv) {
        const [ff, fr] = unalg(mv.from);
        const [tf, tr] = unalg(mv.to);
        if (mv.piece.toLowerCase() === "p" && Math.abs(tr - fr) === 2) {
          const cap = map[alg(tf - 1, tr)] || map[alg(tf + 1, tr)];
          if (cap && cap.toLowerCase() === "p") st.ep = alg(tf, (fr + tr) / 2);
        }
        if (mv.piece === "K") st.rights = st.rights.replace(/[KQ]/g, "");
        if (mv.piece === "k") st.rights = st.rights.replace(/[kq]/g, "");
        for (const [sq, ch] of [["h1", "K"], ["a1", "Q"], ["h8", "k"], ["a8", "q"]])
          if (mv.from === sq || mv.to === sq) st.rights = st.rights.replace(ch, "");
        st.rights = st.rights.replace(/-/g, "") || "-";
      }
    }
    st.turn = next;
    prevMap = map;
  }

  /* ---------- analysis ---------- */
  function forceAnalyze() {
    analyzedSig = "";
    lastSig = "";
    lastSigAt = 0;
    analyze(true);
  }

  function dumpOnce() {
    if (dumped || !board) return;
    dumped = true;
    const els = allElements(board);
    const sample = els.slice(0, 20)
      .map((e) => `<${e.tagName.toLowerCase()} class="${e.className}">`).join(" ");
    log(`--- AUTO DUMP elements=${els.length} ---`);
    log(sample);
  }

  setInterval(() => {
    if (!isUnlocked() || !S.enabled || !S.auto || !board) return;
    if (autoMoving) return;
    const map = snapshot();
    if (!map || !Object.keys(map).length) return;
    const sig = sigOf(map);
    const now = Date.now();

    if (sig !== lastSig) { lastSig = sig; lastSigAt = now; return; }
    if (now - lastSigAt < SETTLE_MS) return;
    if (isDragging()) return;
    if (sig === analyzedSig) return;

    analyzedSig = sig;
    analyze(false);
  }, TICK_MS);

  async function analyze(force) {
    if (!S.enabled) { log("analyze skipped: disabled"); return; }
    if (!board) { log("analyze skipped: no board"); return; }
    const map = snapshot();
    if (!map || !Object.keys(map).length) {
      log(`analyze skipped: 0 pieces read (elements=${allElements(board).length})`);
      dumpOnce();
      return;
    }
    updateState(map);
    updateColorLabel();

    if (S.onlyMyTurn && !force && st.turn !== myColor()) {
      result = null;
      clear();
      setStatus("waiting for opponent");
      if (panel) {
        panel.querySelector(".lines").innerHTML = "";
        const m = panel.querySelector(".lines-depth");
        if (m) m.textContent = "";
      }
      return;
    }

    const fen = buildFen(map);
    if (fen === prevFen) { if (!result) setStatus("your move"); return; }
    prevFen = fen;

    if (cache.has(fen)) {
      result = cache.get(fen);
      render();
      setStatus("your move");
      maybeAutoMove(fen, sigOf(map));
      return;
    }

    const id = ++reqId;
    setStatus("thinking…");
    const depth = S.depth > 0 ? S.depth : Math.round(8 + (S.elo - 800) / 200);
    const multipv = S.badMoves ? 5 : 3;
    log(`→ request elo=${S.elo} depth=${depth} multipv=${multipv} turn=${st.turn} me=${myColor()}`);
    let res;
    try {
      res = await new Promise((r) =>
        chrome.runtime.sendMessage({
          type: "analyze",
          payload: { requestId: String(id), fen, elo: S.elo, depth, multipv }
        }, r)
      );
    } catch (e) {
      res = { ok: false, error: "message failed: " + e.message };
    }
    if (id !== reqId) { log("stale response dropped"); return; }
    if (res?.data?.requestId && res.data.requestId !== String(id)) {
      log("auto-analysis: mismatched request id dropped");
      return;
    }
    if (res?.data?.fen && res.data.fen !== fen) {
      log("auto-analysis: mismatched position dropped");
      return;
    }
    if (!res) { log("← no response from background"); setStatus("no response"); retry(); return; }
    if (!res.ok) {
      log(`← error: ${res.error}`);
      setStatus(res.error || "error");
      result = { error: res.error, fen };
      render();
      retry();
      return;
    }
    log(`← ok bestmove=${res.data?.bestmove} lines=${(res.data?.lines || []).length}`);
    result = { ...res.data, fen };
    cache.set(fen, result);
    if (cache.size > 250) cache.delete(cache.keys().next().value);
    setStatus("your move");
    render();
    maybeAutoMove(fen, sigOf(map));
  }

  function retry() {
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => forceAnalyze(), 4000);
  }

  /* ---------- bad-move injector ---------- */
  function worstAlternative(res, best) {
    const me = myColor();
    const base = scoreNum((res.lines || [])[0]);
    const seen = new Set([best.slice(0, 4)]);
    const alts = [];

    for (const l of (res.lines || [])) {
      const u = ((l.pv && l.pv[0]) || "").toLowerCase();
      if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(u)) continue;
      if (seen.has(u.slice(0, 4))) continue;
      if (u === lastPlayed) continue;
      seen.add(u.slice(0, 4));
      const loss = me === "w" ? base - scoreNum(l) : scoreNum(l) - base;
      alts.push({ u, loss });
    }

    if (!alts.length) return null;
    alts.sort((a, b) => b.loss - a.loss);
    const strong = alts.filter((a) => a.loss > 0.15);
    const pool = (strong.length ? strong : alts).slice(0, Math.min(3, (strong.length || alts).length));
    return pool[Math.floor(Math.random() * pool.length)].u;
  }

  function pickMove(res) {
    const best = (res.bestmove || "").toLowerCase();
    if (!S.badMoves) return { uci: best, bad: false };

    if (badRemaining <= 0 && movesSinceBad >= nextBadAt) {
      badRemaining = badCountRange();
      movesSinceBad = 0;
      log(`bad-move window opened: ${badRemaining}`);
    }
    if (badRemaining > 0) {
      const alt = worstAlternative(res, best);
      if (alt) return { uci: alt, bad: true };
      log("bad-move: no alternative line, using best");
    }
    return { uci: best, bad: false };
  }

  /* ---------- auto-play ---------- */
  function maybeAutoMove(fen, sig) {
    clearTimeout(moveTimer);
    planned = null;
    if (!S.autoMove || !S.enabled || autoMoving) return;
    if (!result || !result.bestmove || !fen) return;
    if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(result.bestmove)) return;
    if (fen !== prevFen) return;
    if (st.turn !== myColor()) return;

    const pick = pickMove(result);
    if (!pick || pick.uci === lastPlayed) return;

    const min = Math.max(0, Number(S.moveDelayMin) || 0);
    const max = Math.max(min, Number(S.moveDelayMax) || min);
    const delay = min === max ? min : min + Math.random() * (max - min);

    if (pick.bad) {
      planned = { uci: pick.uci, bad: true, fen };
      setStatus("bad move queued");
      render();
    }
    moveTimer = setTimeout(() => tryMove(sig, pick.uci, 0, pick.bad), Math.round(delay));
  }

  function tryMove(sig, uci, attempt, bad) {
    if (!board || autoMoving) return;
    const map = snapshot();
    if (!map) return;
    if (sigOf(map) !== sig) { log("auto-move: position changed, skipped"); return; }
    if (isDragging()) {
      if (attempt >= 4) { log("auto-move: still dragging, gave up"); return; }
      moveTimer = setTimeout(() => tryMove(sig, uci, attempt + 1, bad), 180);
      return;
    }
    playMove(uci, map, bad);
  }

  function sqCenter(sq) {
    const [f, r] = unalg(sq);
    const rect = board.getBoundingClientRect();
    const sqSize = rect.width / 8;
    const flip = isFlipped();
    return {
      x: rect.left + (flip ? 7 - f + 0.5 : f + 0.5) * sqSize,
      y: rect.top + (flip ? r + 0.5 : 7 - r + 0.5) * sqSize,
    };
  }

  function fire(type, x, y) {
    let target = document.elementFromPoint(x, y);
    if (!target || target === board || (overlay && overlay.contains(target)) || target === evalbar)
      target = board || document.body;
    const opts = {
      bubbles: true, cancelable: true, composed: true,
      clientX: x, clientY: y, screenX: x, screenY: y,
      button: 0, buttons: type === "pointerup" ? 0 : 1,
      pointerId: 1, pointerType: "mouse", isPrimary: true, view: window,
    };
    target.dispatchEvent(new PointerEvent(type, opts));
  }

  async function pickQueen() {
    const els = allElements(document.documentElement).filter((e) =>
      e.classList && [...e.classList].some((c) => /promotion-piece|promotion-option/i.test(c)));
    const q = els.find((e) =>
      [...e.classList].some((c) => /^(queen|q)$/i.test(c)) || e.getAttribute("data-piece") === "q");
    if (!q) { log("promotion: queen button not found"); return; }
    const r = q.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    fire("pointerdown", x, y);
    await sleep(20);
    fire("pointerup", x, y);
    await sleep(160);
    if (q.isConnected && q.getBoundingClientRect().width) { q.click(); log("promotion: fallback click"); }
  }

  async function playMove(uci, map, bad) {
    if (autoMoving || !board) return;
    const fromSq = uci.slice(0, 2), toSq = uci.slice(2, 4);
    if (fromSq === toSq) return;
    const piece = map[fromSq];
    if (!piece) { log(`auto-move: no piece on ${fromSq}`); return; }

    if (bad) {
      badRemaining = Math.max(0, badRemaining - 1);
      movesSinceBad = 0;
      if (badRemaining === 0) {
        nextBadAt = badEveryRange();
        log(`bad-move window closed, next in ${nextBadAt}`);
      }
    } else {
      movesSinceBad++;
    }

    autoMoving = true;
    lastPlayed = uci;
    analyzedSig = "";
    lastSig = "";
    lastSigAt = Date.now();
    log(`auto-move ${uci}${bad ? " (bad)" : ""}`);

    try {
      const a = sqCenter(fromSq), b = sqCenter(toSq);
      fire("pointerdown", a.x, a.y);
      await sleep(22);
      fire("pointermove", a.x + (b.x - a.x) * 0.45, a.y + (b.y - a.y) * 0.45);
      await sleep(22);
      fire("pointermove", b.x, b.y);
      await sleep(22);
      fire("pointerup", b.x, b.y);

      const promo = piece.toLowerCase() === "p" && (toSq[1] === "8" || toSq[1] === "1");
      if (promo) { await sleep(150); await pickQueen(); }
    } finally {
      await sleep(200);
      autoMoving = false;
      result = null;
      clear();
      setStatus(bad ? "played bad move" : "played");
    }
  }

  /* ---------- panel ---------- */
  const ICONS = {
    knight: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21h14"/><path d="M7 21v-2.5c0-1.2.6-2.3 1.6-3l1.4-1c.5-.4.6-1.1.2-1.6l-.7-.9H7.5c-1.1 0-2-.9-2-2 0-.6.3-1.2.8-1.6L10 5l1.5-2 2.5 1.5c2.8 1.7 4.5 4.7 4.5 8V21"/></svg>',
    key: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="15" r="4"/><path d="m10.8 12.2 8.2-8.2"/><path d="m16 7 2.5 2.5"/><path d="m19 4 1.5 1.5"/></svg>',
    minus: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 12h12"/></svg>',
    plus: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 6v12"/><path d="M6 12h12"/></svg>',
    bolt: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5 19 19 5"/><path d="M9 5h10v10"/></svg>',
    bar: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M12 4v16"/><path d="M7 14v6"/><path d="M17 9v11"/></svg>',
    turn: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/></svg>',
    play: '<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M8 5v14l11-7Z"/></svg>',
    bug: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="7" width="8" height="11" rx="4"/><path d="M9.5 5.5 8 4"/><path d="M14.5 5.5 16 4"/><path d="M8 11H4.5"/><path d="M16 11h3.5"/><path d="M8 15H5"/><path d="M16 15h3"/></svg>',
    chev: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>',
  };

  function eloTier(v) {
    if (v < 1100) return "Beginner";
    if (v < 1500) return "Casual";
    if (v < 1900) return "Club";
    if (v < 2300) return "Expert";
    if (v < 2700) return "Master";
    return "Engine";
  }

  function paintSlider(slider) {
    const min = slider.min !== "" ? +slider.min : 800;
    const max = slider.max !== "" ? +slider.max : 3650;
    const span = max - min;
    const pct = span > 0 ? Math.max(0, Math.min(100, ((+slider.value - min) / span) * 100)) : 0;
    slider.style.background = `linear-gradient(90deg,#f3f4f6 ${pct}%,#23262e ${pct}%)`;
  }

  function buildPanel() {
    if (panel || !isUnlocked()) return;
    panel = document.createElement("div");
    panel.id = "vc-panel";
    panel.innerHTML = `
      <div class="h">
        <span class="mark">${ICONS.knight}</span>
        <div class="title-wrap"><span class="title">VodkaCheats</span><span class="dot"></span></div>
        <span class="sp"></span>
        <div class="h-actions">
          <button class="lock" title="Account">${ICONS.key}</button>
          <button class="min" title="Minimize">${ICONS.minus}</button>
        </div>
      </div>
      <div class="b">
        <div class="meta"><div class="me"></div><div class="st"></div></div>
        <div class="ctrl">
          <div class="ctrl-top">
            <label>Strength</label>
            <div class="elo-wrap"><span class="tier">${eloTier(S.elo)}</span><output>${S.elo}</output></div>
          </div>
          <input class="elo-slider" type="range" min="800" max="3650" step="50" value="${S.elo}">
          <div class="ticks"><span>800</span><span>2200</span><span>3650</span></div>
        </div>
        <div class="ctrl delay-ctrl">
          <div class="ctrl-top">
            <label>Minimum move delay</label>
            <output class="min-delay-output">${((S.moveDelayMin || 0) / 1000).toFixed(2)}s</output>
          </div>
          <input class="delay-slider min-delay" type="range" min="0" max="10000" step="100" value="${S.moveDelayMin}">
          <div class="ctrl-top delay-row">
            <label>Maximum move delay</label>
            <output class="max-delay-output">${((S.moveDelayMax || 0) / 1000).toFixed(2)}s</output>
          </div>
          <input class="delay-slider max-delay" type="range" min="0" max="10000" step="100" value="${S.moveDelayMax}">
          <div class="ticks"><span>0s</span><span>5s</span><span>10s</span></div>
        </div>
        <div class="toggles">
          <button data-t="auto">${ICONS.bolt}<span class="lbl">Auto</span><span class="ind"></span></button>
          <button data-t="autoMove">${ICONS.play}<span class="lbl">Auto move</span><span class="ind"></span></button>
          <button data-t="badMoves">${ICONS.bug}<span class="lbl">Bad moves</span><span class="ind"></span></button>
          <button data-t="showArrow">${ICONS.arrow}<span class="lbl">Arrow</span><span class="ind"></span></button>
          <button data-t="showEval">${ICONS.bar}<span class="lbl">Eval bar</span><span class="ind"></span></button>
          <button data-t="onlyMyTurn">${ICONS.turn}<span class="lbl">My turn</span><span class="ind"></span></button>
        </div>
        <div class="lines-card">
          <div class="lines-head"><span>Top lines</span><span class="lines-depth"></span></div>
          <div class="lines"></div>
        </div>
        <button class="go">${ICONS.play}<span>Analyze</span><kbd>Alt+A</kbd></button>
        <button class="review-go" type="button">${ICONS.bar}<span>Post-game review (paste PGN)</span></button>
        <div class="review-card" style="display:none">
          <div class="review-head"><span>Post-game review</span><span class="review-status"></span></div>
          <div class="review-results"></div>
        </div>
        <details class="diag">
          <summary><span>Diagnostics</span>${ICONS.chev}</summary>
          <div class="diag-body">
            <div class="row">
              <button class="test">Test</button>
              <button class="dump">Dump DOM</button>
              <button class="copylog">Copy log</button>
            </div>
            <div class="logbox"></div>
          </div>
        </details>
      </div>`;
    document.body.appendChild(panel);
    placePanel();
    updateColorLabel();

    const head = panel.querySelector(".h");
    let drag = null;
    head.addEventListener("mousedown", (e) => {
      if (e.target.closest(".min, .lock")) return;
      const r = panel.getBoundingClientRect();
      drag = { dx: e.clientX - r.left, dy: e.clientY - r.top };
      e.preventDefault();
    });
    addEventListener("mousemove", (e) => {
      if (!drag) return;
      panelPos = { x: e.clientX - drag.dx, y: e.clientY - drag.dy };
      placePanel();
    });
    addEventListener("mouseup", () => {
      if (drag) { chrome.storage.local.set({ panelPos }); drag = null; }
    });

    const minBtn = panel.querySelector(".min");
    minBtn.onclick = () => {
      const m = panel.classList.toggle("min");
      minBtn.innerHTML = m ? ICONS.plus : ICONS.minus;
      minBtn.title = m ? "Expand" : "Minimize";
    };
    panel.querySelector(".lock").onclick = () => window.__vcGateOpen && window.__vcGateOpen();
    panel.querySelector(".go").onclick = () => forceAnalyze();
    panel.querySelector(".review-go").onclick = () => postGameReview();
    panel.querySelector(".test").onclick = async () => {
      log("manual test");
      let r;
      try { r = await new Promise((x) => chrome.runtime.sendMessage({ type: "ping" }, x)); }
      catch (e) { r = { ok: false, error: e.message }; }
      log(`test: ${r?.ok ? "reachable" : "failed — " + (r?.error || "?")}`);
    };
    panel.querySelector(".dump").onclick = () => { if (board) { dumped = false; dumpOnce(); } };
    panel.querySelector(".copylog").onclick = () => {
      navigator.clipboard.writeText(LOG.join("\n"));
      log("log copied");
    };
    const slider = panel.querySelector(".elo-slider");
    slider.oninput = (e) => {
      S.elo = +e.target.value;
      panel.querySelector("output").textContent = S.elo;
      panel.querySelector(".tier").textContent = eloTier(S.elo);
      paintSlider(slider);
      chrome.storage.local.set({ elo: S.elo });
    };
    slider.onchange = () => forceAnalyze();
    const minDelaySlider = panel.querySelector(".min-delay");
    const maxDelaySlider = panel.querySelector(".max-delay");
    const setDelayOutputs = () => {
      panel.querySelector(".min-delay-output").textContent = ((S.moveDelayMin || 0) / 1000).toFixed(2) + "s";
      panel.querySelector(".max-delay-output").textContent = ((S.moveDelayMax || 0) / 1000).toFixed(2) + "s";
      paintSlider(minDelaySlider);
      paintSlider(maxDelaySlider);
    };
    minDelaySlider.oninput = (e) => {
      S.moveDelayMin = +e.target.value;
      if (S.moveDelayMin > S.moveDelayMax) {
        S.moveDelayMax = S.moveDelayMin;
        maxDelaySlider.value = S.moveDelayMax;
      }
      setDelayOutputs();
      chrome.storage.local.set({ moveDelayMin: S.moveDelayMin, moveDelayMax: S.moveDelayMax });
    };
    maxDelaySlider.oninput = (e) => {
      S.moveDelayMax = +e.target.value;
      if (S.moveDelayMax < S.moveDelayMin) {
        S.moveDelayMin = S.moveDelayMax;
        minDelaySlider.value = S.moveDelayMin;
      }
      setDelayOutputs();
      chrome.storage.local.set({ moveDelayMin: S.moveDelayMin, moveDelayMax: S.moveDelayMax });
    };
    panel.querySelectorAll("button[data-t]").forEach((b) => {
      b.onclick = () => chrome.storage.local.set({ [b.dataset.t]: !S[b.dataset.t] });
    });

    syncPanel();
    syncLock();
    log("panel ready");
    ping();
    clearInterval(pingTimer);
    pingTimer = setInterval(ping, 15000);
  }

  function placePanel() {
    if (!panel) return;
    const p = panelPos || { x: innerWidth - 340, y: 84 };
    panel.style.left = Math.max(8, Math.min(innerWidth - 324, p.x)) + "px";
    panel.style.top = Math.max(8, Math.min(innerHeight - 120, p.y)) + "px";
  }

  function syncPanel() {
    if (!panel) return;
    const slider = panel.querySelector(".elo-slider");
    panel.querySelector("output").textContent = S.elo;
    panel.querySelector(".tier").textContent = eloTier(S.elo);
    slider.value = S.elo;
    paintSlider(slider);
    const minDelaySlider = panel.querySelector(".min-delay");
    const maxDelaySlider = panel.querySelector(".max-delay");
    minDelaySlider.value = S.moveDelayMin;
    maxDelaySlider.value = S.moveDelayMax;
    panel.querySelector(".min-delay-output").textContent = ((S.moveDelayMin || 0) / 1000).toFixed(2) + "s";
    panel.querySelector(".max-delay-output").textContent = ((S.moveDelayMax || 0) / 1000).toFixed(2) + "s";
    paintSlider(minDelaySlider);
    paintSlider(maxDelaySlider);
    panel.querySelectorAll("button[data-t]").forEach((b) => b.classList.toggle("on", !!S[b.dataset.t]));
  }

  function setStatus(t) {
    if (panel) panel.querySelector(".st").textContent = t;
  }

  async function ping() {
    let r;
    try { r = await new Promise((x) => chrome.runtime.sendMessage({ type: "ping" }, x)); }
    catch { r = { ok: false, error: "message failed" }; }
    const d = panel && panel.querySelector(".dot");
    if (d) d.className = "dot " + (r && r.ok ? "ok" : "bad");
    if (!r || !r.ok) { setStatus(r?.error || "server down"); log(`ping: ${r?.error || "down"}`); }
    else if (panel && !panel.querySelector(".st").textContent) setStatus("");
  }

  /* ---------- post-game PGN review (completed games only) ---------- */
  function fenToPosition(fen) {
    const parts = (fen || "8/8/8/8/8/8/8/8 w - - 0 1").trim().split(/\s+/);
    const board = {};
    const rows = (parts[0] || "8/8/8/8/8/8/8/8").split("/");
    rows.forEach((row, ri) => {
      let f = 0;
      for (const ch of row) {
        if (/\d/.test(ch)) f += +ch;
        else { board[FILES[f] + (8 - ri)] = ch; f++; }
      }
    });
    return { board, turn: parts[1] || "w", rights: parts[2] || "-", ep: parts[3] || "-" };
  }

  function positionFen(pos) {
    const rows = [];
    for (let r = 8; r >= 1; r--) {
      let row = "", gap = 0;
      for (let f = 0; f < 8; f++) {
        const p = pos.board[FILES[f] + r];
        if (p) { if (gap) { row += gap; gap = 0; } row += p; } else gap++;
      }
      if (gap) row += gap;
      rows.push(row);
    }
    return `${rows.join("/")} ${pos.turn} ${pos.rights || "-"} ${pos.ep || "-"} 0 1`;
  }

  function cleanPgn(pgn) {
    const fenMatch = pgn.match(/\[FEN\s+"([^"]+)"\]/i);
    let text = pgn.replace(/^\s*\[[^\]]+\]\s*$/gm, "");
    text = text.replace(/\{[^}]*\}/g, " ").replace(/;[^\n\r]*/g, " ");
    let prev;
    do { prev = text; text = text.replace(/\([^()]*\)/g, " "); } while (text !== prev);
    text = text.replace(/\d+\.(\.\.)?/g, " ").replace(/\$\d+/g, " ")
      .replace(/\b(1-0|0-1|1\/2-1\/2|\*)\b/g, " ");
    const moves = text.match(/[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?|O-O(?:-O)?/gi) || [];
    return { fen: fenMatch ? fenMatch[1] : "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", moves };
  }

  function pseudoReach(piece, from, to) {
    const ff = FILES.indexOf(from[0]), fr = +from[1];
    const tf = FILES.indexOf(to[0]), tr = +to[1];
    const df = tf - ff, dr = tr - fr;
    const p = piece.toLowerCase();
    if (p === "n") return (Math.abs(df) === 1 && Math.abs(dr) === 2) || (Math.abs(df) === 2 && Math.abs(dr) === 1);
    if (p === "k") return Math.max(Math.abs(df), Math.abs(dr)) === 1;
    if (p === "r") return (df === 0 || dr === 0) && (df !== 0 || dr !== 0);
    if (p === "b") return Math.abs(df) === Math.abs(dr) && df !== 0;
    if (p === "q") return ((df === 0 || dr === 0) || Math.abs(df) === Math.abs(dr)) && (df !== 0 || dr !== 0);
    return false;
  }

  function applySan(pos, rawSan) {
    const san = rawSan.replace(/[+#?!]+/g, "").replace(/0-0/g, "O-O");
    const board = { ...pos.board };
    const side = pos.turn;
    let rights = pos.rights === "-" ? "" : pos.rights;
    const castle = /^O-O(?:-O)?/.test(san);
    if (castle) {
      const rank = side === "w" ? "1" : "8";
      const kingFrom = "e" + rank;
      const queenside = san === "O-O-O";
      const kingTo = (queenside ? "c" : "g") + rank;
      const rookFrom = (queenside ? "a" : "h") + rank;
      const rookTo = (queenside ? "d" : "f") + rank;
      board[kingTo] = board[kingFrom]; delete board[kingFrom];
      board[rookTo] = board[rookFrom]; delete board[rookFrom];
      rights = rights.replace(side === "w" ? /[KQ]/g : /[kq]/g, "");
      pos.board = board; pos.turn = side === "w" ? "b" : "w"; pos.rights = rights || "-"; pos.ep = "-";
      return kingFrom + kingTo;
    }

    const targetMatch = san.match(/([a-h][1-8])(?:=[QRBN])?$/i);
    if (!targetMatch) return null;
    const to = targetMatch[1].toLowerCase();
    const capture = san.includes("x");
    const piecePart = /^[KQRBN]/.test(san) ? san[0].toLowerCase() : "p";
    const dis = san.slice(piecePart === "p" ? (capture ? 0 : 0) : 1, -targetMatch[0].length).replace("x", "");
    let from = null;
    if (piecePart === "p") {
      const tf = FILES.indexOf(to[0]), tr = +to[1];
      const candidates = [];
      for (const sq of Object.keys(board)) {
        if (board[sq] !== (side === "w" ? "P" : "p")) continue;
        const ff = FILES.indexOf(sq[0]), fr = +sq[1];
        if (capture) {
          if (Math.abs(ff - tf) === 1 && fr + (side === "w" ? 1 : -1) === tr) candidates.push(sq);
        } else if (ff === tf && fr + (side === "w" ? 1 : -1) === tr) candidates.push(sq);
        else if (ff === tf && fr + (side === "w" ? 2 : -2) === tr && (side === "w" ? fr === 2 : fr === 7)) candidates.push(sq);
      }
      from = candidates[0] || null;
    } else {
      const wanted = side === "w" ? piecePart.toUpperCase() : piecePart;
      for (const sq of Object.keys(board)) {
        if (board[sq] !== wanted || !pseudoReach(wanted, sq, to)) continue;
        if (dis && dis[0] >= "a" && dis[0] <= "h" && sq[0] !== dis[0]) continue;
        if (dis && /\d/.test(dis) && sq[1] !== dis) continue;
        from = sq; break;
      }
    }
    if (!from) return null;
    const piece = board[from];
    const promo = san.match(/=([QRBN])/i);
    if (piece.toLowerCase() === "p" && capture && !board[to] && pos.ep === to) {
      delete board[to[0] + (+to[1] + (side === "w" ? -1 : 1))];
    }
    delete board[from];
    board[to] = promo ? (side === "w" ? promo[1].toUpperCase() : promo[1].toLowerCase()) : piece;
    if (piece === "K") rights = rights.replace(/[KQ]/g, "");
    if (piece === "k") rights = rights.replace(/[kq]/g, "");
    const rookRights = { a1: "Q", h1: "K", a8: "q", h8: "k" };
    if (rookRights[from]) rights = rights.replace(rookRights[from], "");
    if (rookRights[to]) rights = rights.replace(rookRights[to], "");
    let ep = "-";
    if (piece.toLowerCase() === "p" && Math.abs(+to[1] - +from[1]) === 2)
      ep = to[0] + (+from[1] + +to[1]) / 2;
    pos.board = board; pos.turn = side === "w" ? "b" : "w"; pos.rights = rights || "-"; pos.ep = ep;
    return from + to + (promo ? promo[1].toLowerCase() : "");
  }

  function analyzeFen(fen) {
    const depth = S.depth > 0 ? S.depth : Math.round(8 + (S.elo - 800) / 200);
    const requestId = `review-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    return new Promise((resolve) =>
      chrome.runtime.sendMessage({
        type: "analyze",
        payload: { requestId, fen, elo: S.elo, depth, multipv: 3 }
      }, (r) => {
        const data = r && r.ok ? r.data : null;
        if (data && data.requestId !== requestId) return resolve(null);
        if (data && data.fen !== fen) return resolve(null);
        resolve(data);
      })
    );
  }

  function reviewLabel(loss, isBest, before, playedAfter) {
    if (isBest && before < -1.5 && playedAfter - before > 1.5) return "Brilliant";
    if (isBest && Math.abs(before) > 2) return "Great";
    if (isBest) return "Best";
    if (loss < 0.35) return "Excellent";
    if (loss < 0.8) return "Good";
    if (loss < 1.7) return "Inaccuracy";
    if (loss < 3) return "Mistake";
    return "Blunder";
  }

  async function postGameReview() {
    if (!S.token) { setStatus("access token required"); return; }
    const pgn = prompt("Paste the PGN for a completed game:");
    if (!pgn) return;
    const card = panel && panel.querySelector(".review-card");
    const out = panel && panel.querySelector(".review-results");
    const status = panel && panel.querySelector(".review-status");
    if (!card || !out) return;
    card.style.display = "block";
    out.innerHTML = "";
    status.textContent = "analyzing…";
    const parsed = await new Promise((resolve) =>
      chrome.runtime.sendMessage({ type: "review-pgn", pgn }, resolve)
    );
    if (!parsed?.ok) { status.textContent = parsed?.error || "PGN parse failed"; return; }
    if (!parsed.moves.length) { status.textContent = "No moves found in PGN"; return; }
    for (let i = 0; i < parsed.moves.length; i++) {
      const move = parsed.moves[i];
      const before = await analyzeFen(move.beforeFen);
      if (!before) { status.textContent = "analysis failed"; return; }
      const beforeScore = scoreNum(before.lines?.[0]);
      const after = await analyzeFen(move.afterFen);
      if (!after) { status.textContent = "analysis failed"; return; }
      const afterScore = scoreNum(after.lines?.[0]);
      const playedFromMover = -afterScore;
      const loss = beforeScore - playedFromMover;
      const isBest = (before.bestmove || "").slice(0, 4) === (move.uci || "").slice(0, 4);
      const label = reviewLabel(loss, isBest, beforeScore, playedFromMover);
      const cls = label.toLowerCase();
      const row = document.createElement("div");
      row.className = "review-row";
      const number = document.createElement("span");
      const mover = i % 2 === 0 ? "w" : "b";
      number.textContent = `${Math.floor(i / 2) + 1}${mover === "w" ? "." : "..."}`;
      const labelEl = document.createElement("span");
      labelEl.className = `label ${cls}`;
      labelEl.textContent = label;
      const moveEl = document.createElement("span");
      moveEl.textContent = move.san;
      row.append(number, labelEl, moveEl);
      out.appendChild(row);
      status.textContent = `${i + 1}/${parsed.moves.length}`;
    }
    status.textContent = "complete";
  }

  /* ---------- drawing ---------- */
  function ensureOverlay() {
    if (overlay) return;
    overlay = document.createElement("div");
    overlay.id = "vc-overlay";
    overlay.innerHTML = "<svg></svg>";
    document.body.appendChild(overlay);
    svg = overlay.querySelector("svg");
    evalbar = document.createElement("div");
    evalbar.id = "vc-eval";
    evalbar.innerHTML = "<i></i>";
    document.body.appendChild(evalbar);
  }

  function clear() {
    svg && (svg.innerHTML = "");
    evalbar && (evalbar.style.display = "none");
    planned = null;
  }

  function center(f, r, rect, sq, flip) {
    return {
      x: rect.left + (flip ? 7 - f + 0.5 : f + 0.5) * sq,
      y: rect.top + (flip ? r + 0.5 : 7 - r + 0.5) * sq,
    };
  }

  function scoreNum(line) {
    if (!line || !line.score) return 0;
    const [kind, val] = line.score.split(" ");
    return kind === "mate" ? (+val > 0 ? 15 : -15) : +val / 100;
  }

  function animateEval() {
    if (!evalbar) return;
    const diff = evalTarget - evalCurrent;
    if (Math.abs(diff) < 0.001) {
      evalCurrent = evalTarget;
      evalbar.firstChild.style.height = evalCurrent * 100 + "%";
      evalFrame = 0;
      return;
    }
    evalCurrent += diff * 0.16;
    evalbar.firstChild.style.height = evalCurrent * 100 + "%";
    evalFrame = requestAnimationFrame(animateEval);
  }

  function setSmoothEval(white, flip) {
    evalTarget = flip ? 1 - white : white;
    evalbar.firstChild.style.background = flip ? "#22262d" : "#e9e9e9";
    if (!evalFrame) evalFrame = requestAnimationFrame(animateEval);
  }

  function render() {
    if (!overlay || !board) return;
    if (!isUnlocked()) return clear();
    const rect = board.getBoundingClientRect();
    if (!rect.width) return clear();
    if (!result || !result.fen) return clear();

    const sq = rect.width / 8;
    const flip = isFlipped();
    svg.innerHTML = "";

    const showBad = !!(planned && planned.bad && planned.fen === result.fen && planned.uci);
    const arrowUci = showBad ? planned.uci : result.bestmove;
    const accent = showBad ? "#ffa73d" : "#3ddc84";

    if (S.showArrow && arrowUci && arrowUci.length >= 4) {
      const A = center(...unalg(arrowUci.slice(0, 2)), rect, sq, flip);
      const B = center(...unalg(arrowUci.slice(2, 4)), rect, sq, flip);
      const dx = B.x - A.x, dy = B.y - A.y, len = Math.hypot(dx, dy) || 1;
      const ux = dx / len, uy = dy / len, w = sq * 0.13;
      const s = { x: A.x + ux * sq * 0.14, y: A.y + uy * sq * 0.14 };
      const h = { x: B.x - ux * sq * 0.12, y: B.y - uy * sq * 0.12 };
      const b = { x: h.x - ux * sq * 0.3, y: h.y - uy * sq * 0.3 };
      const p1 = { x: b.x - uy * w, y: b.y + ux * w };
      const p2 = { x: b.x + uy * w, y: b.y - ux * w };
      const ns = "http://www.w3.org/2000/svg";
      const line = document.createElementNS(ns, "line");
      Object.entries({ x1: s.x, y1: s.y, x2: b.x, y2: b.y, stroke: accent,
        "stroke-width": sq * 0.16, "stroke-linecap": "round", opacity: 0.85 })
        .forEach(([k, v]) => line.setAttribute(k, v));
      const poly = document.createElementNS(ns, "polygon");
      poly.setAttribute("points", `${h.x},${h.y} ${p1.x},${p1.y} ${p2.x},${p2.y}`);
      poly.setAttribute("fill", accent);
      poly.setAttribute("opacity", 0.85);
      svg.append(line, poly);
    }

    const lines = (result.lines || []).slice(0, 3);
    if (S.showEval && lines.length) {
      const white = Math.max(0, Math.min(1, 0.5 + scoreNum(lines[0]) / 12));
      evalbar.style.display = "block";
      evalbar.style.left = rect.left - 18 + "px";
      evalbar.style.top = rect.top + "px";
      evalbar.style.height = rect.height + "px";
      setSmoothEval(white, flip);
    } else evalbar.style.display = "none";

    if (panel) {
      const box = panel.querySelector(".lines");
      const meta = panel.querySelector(".lines-depth");
      box.innerHTML = "";
      if (meta) {
        const d = lines[0]?.depth || (S.depth > 0 ? S.depth : Math.round(8 + (S.elo - 800) / 200));
        meta.textContent = lines.length ? `depth ${d}` : "";
      }
      for (const l of lines) {
        const row = document.createElement("div");
        row.className = "line-row";
        const sc = document.createElement("span");
        const isMate = l.score?.startsWith("mate");
        const num = scoreNum(l);
        sc.className = "line-score " + (isMate ? "mate" : num > 0.2 ? "pos" : num < -0.2 ? "neg" : "");
        sc.textContent = isMate
          ? "#" + l.score.split(" ")[1]
          : (num > 0 ? "+" : "") + num.toFixed(2);
        const pv = document.createElement("span");
        pv.className = "line-pv";
        pv.textContent = (l.pv || []).slice(0, 5).join(" ");
        row.append(sc, pv);
        box.appendChild(row);
      }
    }
  }
})();