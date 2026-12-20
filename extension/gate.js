(() => {
  if (window.__vcGate) return;
  window.__vcGate = true;

  const USER = "ProPass";
  const PASS = "Password123";
  const AUTH = "vcGateAuthed", NAME = "vcGateUser", SKIP = "vcgSkipped";
  const ALWAYS_PROMPT = false;
  const GUEST_LIMIT = 5;
  const GUEST_COUNT = "vcGateGuestGames";
  const GUEST_LAST_GAME = "vcGateGuestLastGame";

  let authed = false, user = "", avatar = "", root = null, chip = null, chipTimer = 0, isOpen = false;
  let noticeTimer = 0, welcomeTimer = 0, welcoming = false, unlocked = false;
  let guestLimitReached = false;

  // interactive canvas state
  let canvas = null, ctx = null, raf = 0, cw = 0, ch = 0, dpr = 1;
  const ptr = { x: -9999, y: -9999, tx: -9999, ty: -9999, active: false };
  const ripples = [];
  const sparks = [];
  let idleTime = 0;

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function setUnlocked(val) {
    unlocked = !!val;
    window.__vcGateUnlocked = unlocked;
    if (document.documentElement) {
      document.documentElement.toggleAttribute("data-vc-unlocked", unlocked);
    }
    window.dispatchEvent(new CustomEvent("vc-gate-change", { detail: { unlocked } }));
  }

  setUnlocked(false);

  const ICON_KNIGHT =
    '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M5 21h14"/>' +
    '<path d="M7 21v-2.5c0-1.2.6-2.3 1.6-3l1.4-1c.5-.4.6-1.1.2-1.6l-.7-.9H7.5c-1.1 0-2-.9-2-2 0-.6.3-1.2.8-1.6L10 5l1.5-2 2.5 1.5c2.8 1.7 4.5 4.7 4.5 8V21"/>' +
    '<circle cx="11" cy="8.5" r=".7" fill="currentColor" stroke="none"/>' +
    '</svg>';

  const ICON_EYE =
    '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z"/>' +
    '<circle cx="12" cy="12" r="2.8"/>' +
    '</svg>';

  const ICON_EYE_OFF =
    '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M10.7 5.6A10.6 10.6 0 0 1 12 5.5c6.4 0 10 6.5 10 6.5a18.2 18.2 0 0 1-3.1 4"/>' +
    '<path d="M6.6 6.7C3.8 8.5 2 12 2 12s3.6 6.5 10 6.5a10 10 0 0 0 5.3-1.5"/>' +
    '<path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>' +
    '<path d="m3 3 18 18"/>' +
    '</svg>';

  const ICON_CHECK =
    '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M20 6 9 17l-5-5"/>' +
    '</svg>';

  const ICON_ALERT =
    '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<circle cx="12" cy="12" r="9"/><path d="M12 8v4"/><path d="M12 16h.01"/>' +
    '</svg>';

  const ICON_INFO =
    '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/>' +
    '</svg>';

  const ICON_DISCORD =
    '<svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true">' +
    '<path d="M20.32 4.37a19.8 19.8 0 0 0-4.9-1.52.07.07 0 0 0-.08.04c-.21.38-.45.87-.61 1.25a18.27 18.27 0 0 0-5.49 0 12.6 12.6 0 0 0-.62-1.25.08.08 0 0 0-.08-.04c-1.7.29-3.34.81-4.9 1.52a.07.07 0 0 0-.03.03C.53 9.05-.32 13.58.1 18.06a.08.08 0 0 0 .03.06c2.05 1.51 4.04 2.43 6 3.04a.08.08 0 0 0 .08-.03c.46-.63.87-1.3 1.23-2a.08.08 0 0 0-.04-.11 13.1 13.1 0 0 1-1.87-.89.08.08 0 0 1-.01-.13c.13-.09.25-.19.37-.29a.07.07 0 0 1 .08-.01c3.93 1.8 8.18 1.8 12.06 0a.07.07 0 0 1 .08.01c.12.1.25.2.37.29a.08.08 0 0 1-.01.13c-.6.35-1.22.65-1.87.89a.08.08 0 0 0-.04.11c.36.7.77 1.37 1.22 2a.08.08 0 0 0 .09.03c1.96-.61 3.95-1.53 6-3.04a.08.08 0 0 0 .03-.06c.5-5.18-.84-9.68-3.55-13.66a.06.06 0 0 0-.03-.03ZM8.02 15.33c-1.18 0-2.16-1.08-2.16-2.42 0-1.33.96-2.42 2.16-2.42 1.21 0 2.18 1.1 2.16 2.42 0 1.34-.96 2.42-2.16 2.42Zm7.97 0c-1.18 0-2.16-1.08-2.16-2.42 0-1.33.96-2.42 2.16-2.42 1.21 0 2.18 1.1 2.16 2.42 0 1.34-.95 2.42-2.16 2.42Z"/>' +
    '</svg>';

  const CSS = `
  html:not([data-vc-unlocked]) #vc-panel,
  html:not([data-vc-unlocked]) #vc-eval,
  html:not([data-vc-unlocked]) #vc-overlay{
    display:none !important;
  }

  :where(#vcg-root, #vcg-root *){
    box-sizing:border-box;
    margin:0;
    padding:0;
    font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Inter,Roboto,Helvetica,Arial,sans-serif;
    letter-spacing:normal;
    text-transform:none;
  }
  #vcg-root{
    position:fixed;inset:0;z-index:2147483647;
    display:grid;place-items:center;padding:24px;
    background:#090a0c;
    color:#f3f4f6;
    font-size:14px;line-height:1.4;
    overflow:hidden;
    -webkit-font-smoothing:antialiased;
    opacity:1;
    transition:opacity .55s cubic-bezier(.4,0,.2,1);
  }
  #vcg-root.vcg-out{opacity:0;pointer-events:none}

  #vcg-canvas{
    position:absolute;inset:0;width:100%;height:100%;
    display:block;pointer-events:none;
  }

  .vcg-card{
    position:relative;z-index:2;
    width:min(416px,100%);
    padding:32px;
    display:flex;flex-direction:column;gap:24px;
    border-radius:16px;
    background:rgba(16,17,20,.94);
    border:1px solid #24272f;
    backdrop-filter:blur(16px);
    -webkit-backdrop-filter:blur(16px);
    box-shadow:0 32px 80px rgba(0,0,0,.72),0 1px 0 rgba(255,255,255,.045) inset;
    animation:vcg-in .42s cubic-bezier(.16,1,.3,1) both;
  }
  .vcg-card.shake{animation:vcg-shake .36s ease both}
  .vcg-card.exit-to-welcome{
    animation:vcg-card-drop .32s cubic-bezier(.4,0,1,1) forwards;
  }
  @keyframes vcg-in{
    from{opacity:0;transform:translateY(14px) scale(.975)}
    to{opacity:1;transform:none}
  }
  @keyframes vcg-shake{
    15%,85%{transform:translateX(-4px)}30%,70%{transform:translateX(6px)}50%{transform:translateX(-6px)}
  }
  @keyframes vcg-card-drop{
    to{opacity:0;transform:translateY(-14px) scale(.96)}
  }

  .vcg-head{display:flex;flex-direction:column;gap:20px}
  .vcg-brand{display:flex;align-items:center;justify-content:space-between}
  .vcg-brand-l{display:flex;align-items:center;gap:10px}
  .vcg-logo{
    width:32px;height:32px;flex:none;
    display:grid;place-items:center;
    border-radius:8px;color:#f3f4f6;
    background:#17191e;border:1px solid #282c34;
    box-shadow:0 1px 0 rgba(255,255,255,.05) inset;
  }
  .vcg-brand-name{font-size:13.5px;font-weight:600;letter-spacing:-.01em;color:#e6e8ec;line-height:1}
  .vcg-ver{
    font-size:11px;font-weight:500;color:#666c78;line-height:1;
    padding:4px 7px;border-radius:5px;
    background:#16181d;border:1px solid #22252c;
    font-variant-numeric:tabular-nums;
  }
  .vcg-heading{display:flex;flex-direction:column;gap:6px}
  .vcg-head h1{font-size:21px;font-weight:650;letter-spacing:-.022em;color:#f6f7f9;line-height:1.2}
  .vcg-head p{font-size:13.5px;color:#868c98;line-height:1.45}

  .vcg-form{display:flex;flex-direction:column;gap:16px}
  .vcg-fields{display:flex;flex-direction:column;gap:14px}
  .vcg-field{display:flex;flex-direction:column;gap:6px}
  .vcg-lbl-row{display:flex;align-items:center;justify-content:space-between;gap:8px}
  .vcg-field label{font-size:12.5px;font-weight:500;color:#c4c9d2;line-height:1.2}
  .vcg-caps{display:none;font-size:11px;font-weight:500;color:#d8b35e;line-height:1}
  .vcg-caps.on{display:inline}

  .vcg-input-wrap{position:relative;display:flex;align-items:center}
  .vcg-field input{
    width:100%;height:42px;padding:0 13px;
    border-radius:9px;border:1px solid #252831;
    background:#0b0c0f;color:#f3f4f6;
    font-size:13.5px;font-weight:400;line-height:1;
    outline:none;box-shadow:none;
    transition:border-color .15s,box-shadow .15s,background .15s;
  }
  .vcg-field input.has-btn{padding-right:42px}
  .vcg-field input::placeholder{color:#4e5460}
  .vcg-field input:hover{border-color:#323743}
  .vcg-field input:focus{
    border-color:#5f6775;background:#0c0d10;
    box-shadow:0 0 0 3px rgba(255,255,255,.055);
  }
  .vcg-eye{
    position:absolute;right:6px;
    width:30px;height:30px;display:grid;place-items:center;
    border:0;border-radius:6px;background:transparent;
    color:#6b7280;cursor:pointer;
    transition:color .15s,background .15s;
  }
  .vcg-eye:hover{color:#e5e7eb;background:#191b21}

  .vcg-msg{
    display:none;align-items:center;gap:8px;
    font-size:12.5px;line-height:1.35;
    padding:10px 12px;border-radius:8px;
    background:#221315;border:1px solid #412226;color:#f28f8f;
    animation:vcg-msg-in .18s ease both;
  }
  @keyframes vcg-msg-in{from{opacity:0;transform:translateY(-3px)}to{opacity:1;transform:none}}
  .vcg-msg.on{display:flex}
  .vcg-msg svg{flex:none}
  .vcg-msg.info{background:#16181f;border-color:#292d38;color:#c9ced8}

  .vcg-go{
    width:100%;height:42px;padding:0 16px;
    display:flex;align-items:center;justify-content:center;gap:8px;
    border:0;border-radius:9px;cursor:pointer;
    background:#f3f4f6;color:#0b0c0e;
    font-size:13.5px;font-weight:600;line-height:1;letter-spacing:-.005em;
    transition:background .15s,transform .12s,color .2s;
  }
  .vcg-go:hover{background:#ffffff;transform:translateY(-1px)}
  .vcg-go:active{transform:scale(.99)}
  .vcg-go.ok{background:#34c77b;color:#04150c;transform:none}
  .vcg-go:focus-visible,.vcg-oauth:focus-visible,.vcg-skip:focus-visible,.vcg-eye:focus-visible{
    outline:2px solid #7d8594;outline-offset:2px;
  }

  .vcg-div{
    display:flex;align-items:center;gap:12px;
    font-size:11.5px;font-weight:500;color:#5e6470;line-height:1;
  }
  .vcg-div::before,.vcg-div::after{content:"";flex:1;height:1px;background:#1f2229}

  .vcg-alt{display:flex;flex-direction:column;gap:10px}
  .vcg-oauth{
    width:100%;height:42px;padding:0 13px;
    display:flex;align-items:center;gap:11px;
    border-radius:9px;cursor:pointer;
    font-size:13.5px;font-weight:500;line-height:1;
    transition:background .15s,border-color .15s,transform .12s;
  }
  .vcg-oauth:hover{transform:translateY(-1px)}
  .vcg-oauth:active{transform:scale(.99)}
  .vcg-oauth[disabled]{opacity:.7;pointer-events:none;transform:none}
  .vcg-oauth svg{flex:none;display:block}
  .vcg-oauth .lbl{flex:1;text-align:left}
  .vcg-spin{
    width:15px;height:15px;flex:none;border-radius:50%;
    border:2px solid rgba(255,255,255,.2);
    border-top-color:#f3f4f6;
    animation:vcg-rot .7s linear infinite;
  }
  @keyframes vcg-rot{to{transform:rotate(360deg)}}
  .vcg-tag{
    font-size:10.5px;font-weight:500;line-height:1;
    padding:4px 7px;border-radius:5px;white-space:nowrap;
  }

  .vcg-discord{background:#5865F2;border:1px solid #5865F2;color:#ffffff}
  .vcg-discord:hover{background:#4c58dd;border-color:#4c58dd}

  .vcg-bottom{
    display:flex;flex-direction:column;gap:16px;
    padding-top:20px;border-top:1px solid #1e2027;
  }
  .vcg-skip{
    width:100%;height:38px;padding:0 14px;
    display:flex;align-items:center;justify-content:center;
    border-radius:8px;cursor:pointer;
    background:#15171c;border:1px solid #23262f;
    color:#bcc2cc;font-size:12.5px;font-weight:500;line-height:1;
    transition:background .15s,border-color .15s,color .15s;
  }
  .vcg-skip:hover{background:#1c1f26;border-color:#323642;color:#f3f4f6}

  .vcg-foot{
    display:flex;align-items:center;justify-content:space-between;
    font-size:11.5px;color:#5c626e;line-height:1;
  }
  .vcg-foot kbd{
    display:inline-block;padding:3px 6px;margin-right:6px;border-radius:4px;
    background:#17191e;border:1px solid #262a33;
    font-size:10.5px;font-weight:500;line-height:1;color:#9da3b0;
  }

  .vcg-signed{display:flex;flex-direction:column;gap:22px}
  .vcg-signed-head{display:flex;flex-direction:column;gap:14px}
  .vcg-badge{
    width:42px;height:42px;display:grid;place-items:center;border-radius:10px;
    color:#34c77b;background:#12241a;border:1px solid #214a34;
  }
  .vcg-title{font-size:21px;font-weight:650;letter-spacing:-.02em;color:#f5f6f8;line-height:1.2}
  .vcg-sub{font-size:13.5px;color:#868c98;line-height:1.4}
  .vcg-sub b{color:#e5e7eb;font-weight:600}
  .vcg-signed-actions{display:flex;flex-direction:column;gap:10px}

  /* ---- Full-stage Welcome Screen ---- */
  .vcg-welcome{
    position:relative;z-index:2;
    display:flex;flex-direction:column;align-items:center;text-align:center;
    padding:24px;cursor:pointer;user-select:none;
    transition:opacity .5s cubic-bezier(.4,0,.2,1),transform .55s cubic-bezier(.4,0,.2,1);
  }
  .vcg-welcome.out{
    opacity:0;transform:scale(1.03);
  }
  .vcg-w-emblem{
    position:relative;
    width:78px;height:78px;
    display:grid;place-items:center;
    margin-bottom:28px;
  }
  .vcg-w-pulse{
    position:absolute;inset:0;border-radius:50%;
    border:1.5px solid #34c77b;
    opacity:0;pointer-events:none;
    animation:vcg-pulse 1.15s cubic-bezier(.16,1,.3,1) .18s both;
  }
  .vcg-w-pulse.p2{
    border-color:rgba(255,255,255,.35);
    animation:vcg-pulse 1.35s cubic-bezier(.16,1,.3,1) .34s both;
  }
  @keyframes vcg-pulse{
    0%{transform:scale(.68);opacity:.65}
    100%{transform:scale(2.15);opacity:0}
  }
  .vcg-w-disc{
    position:relative;z-index:1;
    width:72px;height:72px;border-radius:50%;
    display:grid;place-items:center;
    background:#0e1612;
    border:1px solid #1b3125;
    animation:vcg-disc-in .58s cubic-bezier(.16,1.38,.4,1) both;
  }
  @keyframes vcg-disc-in{
    0%{transform:scale(.35);opacity:0}
    100%{transform:scale(1);opacity:1}
  }
  .vcg-w-svg{width:72px;height:72px;display:block}
  .vcg-w-ring{
    fill:none;stroke:#34c77b;stroke-width:2.4;
    stroke-linecap:round;
    stroke-dasharray:202;stroke-dashoffset:202;
    transform:rotate(-90deg);transform-origin:36px 36px;
    animation:vcg-draw .56s cubic-bezier(.22,1,.36,1) .08s forwards;
  }
  .vcg-w-tick{
    fill:none;stroke:#f3f4f6;stroke-width:3;
    stroke-linecap:round;stroke-linejoin:round;
    stroke-dasharray:44;stroke-dashoffset:44;
    animation:vcg-draw .42s cubic-bezier(.16,1,.3,1) .34s forwards;
  }
  @keyframes vcg-draw{to{stroke-dashoffset:0}}

  .vcg-w-mask{
    overflow:hidden;
    padding:4px 8px;
  }
  .vcg-w-title{
    font-size:clamp(32px,5vw,44px);
    font-weight:700;
    letter-spacing:-.035em;
    line-height:1.12;
    color:#f6f7f9;
    transform:translateY(115%);
    opacity:0;
    animation:vcg-reveal .68s cubic-bezier(.16,1,.3,1) .28s forwards;
  }
  .vcg-w-title span{color:#34c77b}
  .vcg-w-sub{
    font-size:clamp(16px,2vw,19px);
    font-weight:400;
    letter-spacing:-.01em;
    color:#9aa1ad;
    margin-top:8px;
    transform:translateY(115%);
    opacity:0;
    animation:vcg-reveal .68s cubic-bezier(.16,1,.3,1) .44s forwards;
  }
  @keyframes vcg-reveal{
    to{transform:translateY(0);opacity:1}
  }
  .vcg-w-bar{
    width:140px;height:2px;border-radius:999px;
    background:#1f222a;overflow:hidden;
    margin-top:32px;
    opacity:0;
    animation:vcg-fade-in .4s ease .55s forwards;
  }
  .vcg-w-bar i{
    display:block;width:100%;height:100%;
    background:#f3f4f6;
    transform-origin:left center;
    transform:scaleX(0);
    animation:vcg-bar 2.35s cubic-bezier(.25,.1,.25,1) .62s forwards;
  }
  @keyframes vcg-fade-in{to{opacity:1}}
  @keyframes vcg-bar{to{transform:scaleX(1)}}

  #vcg-chip{
    position:fixed;left:16px;bottom:16px;z-index:2147483640;
    display:flex;align-items:center;gap:8px;height:34px;padding:0 12px;
    border-radius:8px;cursor:pointer;
    background:#111215;border:1px solid #252831;color:#d6d9df;
    font:500 12.5px/1 -apple-system,BlinkMacSystemFont,"Segoe UI",Inter,sans-serif;
    box-shadow:0 8px 24px rgba(0,0,0,.48);
    transition:opacity .25s,border-color .15s,color .15s;
  }
  #vcg-chip:hover{opacity:1;border-color:#3a404c;color:#fff}
  #vcg-chip.dim{opacity:.42}
  #vcg-chip .d{width:6px;height:6px;border-radius:50%;background:#34c77b}
  #vcg-chip .d.off{background:#666c78}
  #vcg-chip .av{width:18px;height:18px;border-radius:50%;object-fit:cover;display:block}

  @media (prefers-reduced-motion:reduce){
    .vcg-card,.vcg-w-pulse,.vcg-w-disc,.vcg-w-ring,.vcg-w-tick,
    .vcg-w-title,.vcg-w-sub,.vcg-w-bar,.vcg-w-bar i{
      animation-duration:.01ms !important;
      animation-delay:0ms !important;
    }
  }`;

  function injectCSS() {
    if (document.getElementById("vcg-style")) return;
    const s = document.createElement("style");
    s.id = "vcg-style";
    s.textContent = CSS;
    (document.head || document.documentElement).appendChild(s);
  }

  /* ---- Interactive Dot Matrix Canvas ---- */
  function resizeCanvas() {
    if (!canvas) return;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    cw = window.innerWidth;
    ch = window.innerHeight;
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
    canvas.style.width = cw + "px";
    canvas.style.height = ch + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function addRipple(x, y, maxR, speed, strength, isAccent) {
    ripples.push({ x, y, r: 0, maxR, speed, strength, isAccent });
  }

  function emitSparks(cx, cy, count) {
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.18;
      const sp = 2.6 + Math.random() * 5.2;
      sparks.push({
        x: cx,
        y: cy,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        size: 2 + Math.random() * 2.2,
        life: 0,
        maxLife: 48 + Math.random() * 28,
        accent: i % 3 !== 0,
      });
    }
  }

  function drawFrame() {
    if (!ctx) return;
    idleTime += 0.014;
    ctx.clearRect(0, 0, cw, ch);

    // smooth cursor follow
    if (ptr.active) {
      ptr.x += (ptr.tx - ptr.x) * 0.12;
      ptr.y += (ptr.ty - ptr.y) * 0.12;
    }

    // update ripples
    for (let i = ripples.length - 1; i >= 0; i--) {
      const rp = ripples[i];
      rp.r += rp.speed;
      if (rp.r > rp.maxR) ripples.splice(i, 1);
    }

    const step = 30;
    const cols = Math.ceil(cw / step) + 1;
    const rows = Math.ceil(ch / step) + 1;
    const ox = (cw - (cols - 1) * step) / 2;
    const oy = (ch - (rows - 1) * step) / 2;
    const cx0 = cw / 2, cy0 = ch / 2;
    const maxDist = Math.hypot(cx0, cy0) || 1;
    const pRadius = 185;
    const pR2 = pRadius * pRadius;

    for (let r = 0; r < rows; r++) {
      const by = oy + r * step;
      for (let c = 0; c < cols; c++) {
        const bx = ox + c * step;

        // soft edge vignette
        const ed = Math.hypot(bx - cx0, by - cy0) / maxDist;
        const vig = Math.max(0, 1 - ed * 0.92);
        if (vig <= 0.02) continue;

        let dx = 0, dy = 0;
        let alpha = 0.085 * vig;
        let radius = 1.1;
        let accentMix = 0;

        // gentle living breath across the grid
        const breath = Math.sin(idleTime + (bx + by) * 0.008) * 0.022;
        alpha += breath * vig;

        // cursor magnetic proximity
        if (ptr.active) {
          const pdx = bx - ptr.x;
          const pdy = by - ptr.y;
          const d2 = pdx * pdx + pdy * pdy;
          if (d2 < pR2) {
            const d = Math.sqrt(d2) || 1;
            const k = 1 - d / pRadius;
            const ease = k * k;
            const push = ease * 9;
            dx += (pdx / d) * push;
            dy += (pdy / d) * push;
            radius += ease * 1.65;
            alpha += ease * 0.52;
            accentMix = Math.max(accentMix, ease * 0.85);
          }
        }

        // ripple wave modulation
        for (let i = 0; i < ripples.length; i++) {
          const rp = ripples[i];
          const rdx = bx - rp.x;
          const rdy = by - rp.y;
          const d = Math.hypot(rdx, rdy) || 1;
          const band = 56;
          const diff = Math.abs(d - rp.r);
          if (diff < band) {
            const fade = Math.max(0, 1 - rp.r / rp.maxR);
            const wave = Math.cos((diff / band) * Math.PI * 0.5) * fade * rp.strength;
            dx += (rdx / d) * wave * 6;
            dy += (rdy / d) * wave * 6;
            radius += wave * 1.8;
            alpha += wave * 0.58;
            if (rp.isAccent) accentMix = Math.max(accentMix, wave);
          }
        }

        if (accentMix > 0.06) {
          const m = Math.min(1, accentMix);
          const R = Math.round(235 + (52 - 235) * m);
          const G = Math.round(238 + (199 - 238) * m);
          const B = Math.round(244 + (123 - 244) * m);
          ctx.fillStyle = "rgba(" + R + "," + G + "," + B + "," + Math.min(0.9, alpha).toFixed(3) + ")";
        } else {
          ctx.fillStyle = "rgba(235,238,244," + Math.min(0.85, Math.max(0, alpha)).toFixed(3) + ")";
        }
        ctx.beginPath();
        ctx.arc(bx + dx, by + dy, radius, 0, 6.2832);
        ctx.fill();
      }
    }

    // subtle hairline links right around cursor
    if (ptr.active) {
      const linkR = 110;
      const startC = Math.max(0, Math.floor((ptr.x - linkR - ox) / step));
      const endC = Math.min(cols - 1, Math.ceil((ptr.x + linkR - ox) / step));
      const startR = Math.max(0, Math.floor((ptr.y - linkR - oy) / step));
      const endR = Math.min(rows - 1, Math.ceil((ptr.y + linkR - oy) / step));
      ctx.lineWidth = 1;
      for (let r = startR; r <= endR; r++) {
        for (let c = startC; c <= endC; c++) {
          const x = ox + c * step;
          const y = oy + r * step;
          const d = Math.hypot(x - ptr.x, y - ptr.y);
          if (d < linkR) {
            const k = (1 - d / linkR) * 0.22;
            ctx.strokeStyle = "rgba(52,199,123," + k.toFixed(3) + ")";
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(ptr.x, ptr.y);
            ctx.stroke();
          }
        }
      }
    }

    // minimal crisp welcome sparks
    for (let i = sparks.length - 1; i >= 0; i--) {
      const sp = sparks[i];
      sp.life++;
      if (sp.life >= sp.maxLife) { sparks.splice(i, 1); continue; }
      sp.x += sp.vx;
      sp.y += sp.vy;
      sp.vx *= 0.93;
      sp.vy *= 0.93;
      const t = 1 - sp.life / sp.maxLife;
      const a = t * t;
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.rotate(0.7854);
      ctx.fillStyle = sp.accent
        ? "rgba(52,199,123," + (a * 0.9).toFixed(3) + ")"
        : "rgba(243,244,246," + (a * 0.85).toFixed(3) + ")";
      const sz = sp.size * (0.5 + 0.5 * t);
      ctx.fillRect(-sz / 2, -sz / 2, sz, sz);
      ctx.restore();
    }

    raf = requestAnimationFrame(drawFrame);
  }

  function onPointerMove(e) {
    if (!ptr.active) {
      ptr.x = ptr.tx = e.clientX;
      ptr.y = ptr.ty = e.clientY;
      ptr.active = true;
    } else {
      ptr.tx = e.clientX;
      ptr.ty = e.clientY;
    }
  }

  function onPointerLeave() {
    ptr.active = false;
  }

  function onRootDown(e) {
    if (e.target.closest(".vcg-card") || welcoming) return;
    addRipple(e.clientX, e.clientY, 520, 9.5, 1.0, true);
  }

  function showMsg(card, text, isInfo) {
    const el = card.querySelector("#vcg-msg");
    if (!el) return;
    clearTimeout(noticeTimer);
    el.innerHTML = (isInfo ? ICON_INFO : ICON_ALERT) + "<span>" + esc(text) + "</span>";
    el.classList.toggle("info", !!isInfo);
    el.classList.add("on");
    if (isInfo) noticeTimer = setTimeout(() => el.classList.remove("on"), 3200);
  }

  function currentGameId() {
    const match = location.pathname.match(/\/game\/(?:live|daily)\/([^/?#]+)/i);
    return match ? location.hostname + ":" + match[1] : "";
  }

  function checkGuestAccess(done) {
    chrome.storage.local.get([GUEST_COUNT, GUEST_LAST_GAME], (v) => {
      const count = Number(v[GUEST_COUNT]) || 0;
      const gameId = currentGameId();
      const lastGame = v[GUEST_LAST_GAME] || "";
      if (gameId && gameId !== lastGame) {
        if (count >= GUEST_LIMIT) {
          guestLimitReached = true;
          done(false);
          return;
        }
        chrome.storage.local.set({
          [GUEST_COUNT]: count + 1,
          [GUEST_LAST_GAME]: gameId
        }, () => {
          guestLimitReached = false;
          done(true);
        });
        return;
      }
          const hasUnfinishedAllowedGame = !!gameId && gameId === lastGame && count <= GUEST_LIMIT;
          guestLimitReached = count >= GUEST_LIMIT && !hasUnfinishedAllowedGame;
          done(!guestLimitReached);
    });
  }

  function paintCard() {
    const card = root.querySelector("#vcg-card");

    if (authed) {
      card.innerHTML =
        '<div class="vcg-signed">' +
          '<div class="vcg-signed-head">' +
            '<div class="vcg-badge">' + ICON_CHECK + '</div>' +
            '<div class="vcg-heading">' +
              '<div class="vcg-title">Signed in</div>' +
              '<div class="vcg-sub">Signed in as <b>' + esc(user) + '</b></div>' +
            '</div>' +
          '</div>' +
          '<div class="vcg-signed-actions">' +
            '<button class="vcg-go" data-a="go">Continue to chess.com</button>' +
            '<button class="vcg-skip" data-a="out">Sign out</button>' +
          '</div>' +
        '</div>';
      card.querySelector('[data-a="go"]').onclick = () => { setUnlocked(true); close(); };
      card.querySelector('[data-a="out"]').onclick = signOut;
      return;
    }

    card.innerHTML =
      '<div class="vcg-head">' +
        '<div class="vcg-brand">' +
          '<div class="vcg-brand-l">' +
            '<div class="vcg-logo">' + ICON_KNIGHT + '</div>' +
            '<span class="vcg-brand-name">VodkaCheats</span>' +
          '</div>' +
          '<span class="vcg-ver">v1.4.0</span>' +
        '</div>' +
        '<div class="vcg-heading">' +
          '<h1>Sign in</h1>' +
          '<p>Enter your account credentials to continue.</p>' +
        '</div>' +
      '</div>' +
      '<form class="vcg-form" novalidate>' +
        '<div class="vcg-fields">' +
          '<div class="vcg-field">' +
            '<label for="vcg-u">Username</label>' +
            '<div class="vcg-input-wrap">' +
              '<input id="vcg-u" type="text" autocomplete="username" spellcheck="false" placeholder="Enter username">' +
            '</div>' +
          '</div>' +
          '<div class="vcg-field">' +
            '<div class="vcg-lbl-row">' +
              '<label for="vcg-p">Password</label>' +
              '<span class="vcg-caps" id="vcg-caps">Caps Lock is on</span>' +
            '</div>' +
            '<div class="vcg-input-wrap">' +
              '<input id="vcg-p" class="has-btn" type="password" autocomplete="current-password" placeholder="Enter password">' +
              '<button class="vcg-eye" type="button" aria-label="Show password" title="Show password">' + ICON_EYE + '</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="vcg-msg" id="vcg-msg" role="status" aria-live="polite"></div>' +
        '<button class="vcg-go" type="submit" id="vcg-submit">Sign in</button>' +
      '</form>' +
      '<div class="vcg-div"><span>or continue with</span></div>' +
      '<div class="vcg-alt">' +
        '<button class="vcg-oauth vcg-discord" type="button" id="vcg-discord">' +
          ICON_DISCORD +
          '<span class="lbl">Continue with Discord</span>' +
        '</button>' +
      '</div>' +
      '<div class="vcg-bottom">' +
        '<button class="vcg-skip" type="button" data-a="skip">Skip for now</button>' +
        '<div class="vcg-foot"><span>Private overlay</span><span><kbd>Esc</kbd>to close</span></div>' +
      '</div>';

    const pw = card.querySelector("#vcg-p");
    const eye = card.querySelector(".vcg-eye");
    const caps = card.querySelector("#vcg-caps");

    eye.onclick = () => {
      const show = pw.type === "password";
      pw.type = show ? "text" : "password";
      eye.innerHTML = show ? ICON_EYE_OFF : ICON_EYE;
      eye.setAttribute("aria-label", show ? "Hide password" : "Show password");
      eye.title = show ? "Hide password" : "Show password";
      pw.focus();
    };

    const checkCaps = (e) => {
      if (typeof e.getModifierState === "function") {
        caps.classList.toggle("on", e.getModifierState("CapsLock"));
      }
    };
    pw.addEventListener("keydown", checkCaps);
    pw.addEventListener("keyup", checkCaps);
    pw.addEventListener("blur", () => caps.classList.remove("on"));

    card.querySelector("form").onsubmit = (e) => { e.preventDefault(); attempt(); };
    card.querySelector("#vcg-discord").onclick = () => attemptDiscord(card);
    card.querySelector('[data-a="skip"]').onclick = skip;
    if (guestLimitReached) showMsg(card, "Guest limit reached: guests can play 5 games. Sign in to ProPass for unlimited access.", false);
    setTimeout(() => { const u = card.querySelector("#vcg-u"); u && u.focus(); }, 180);
  }

  async function attemptDiscord(card) {
    const btn = card.querySelector("#vcg-discord");
    if (!btn || btn.disabled) return;
    btn.disabled = true;
    btn.innerHTML = '<span class="vcg-spin"></span><span class="lbl">Waiting for Discord\u2026</span>';
    const msg = card.querySelector("#vcg-msg");
    if (msg) msg.classList.remove("on");

    let res;
    try {
      res = await new Promise((resolve) =>
        chrome.runtime.sendMessage({ type: "oauth-discord" }, (r) => {
          if (chrome.runtime.lastError) return resolve({ ok: false, error: chrome.runtime.lastError.message });
          resolve(r);
        })
      );
    } catch (e) {
      res = { ok: false, error: e.message || String(e) };
    }

    if (!res || !res.ok) {
      btn.disabled = false;
      btn.innerHTML = ICON_DISCORD + '<span class="lbl">Continue with Discord</span>';
      const errText = res?.error || "Discord sign-in failed.";
      if (res?.redirectUri) {
        console.log("[VodkaCheats] Add this Redirect URI in Discord Developer Portal:", res.redirectUri);
      }
      showMsg(card, errText, false);
      return;
    }

    authed = true;
    user = res.user?.name || "Player";
    avatar = res.user?.picture || "";
    try {
      chrome.storage.local.set({ [AUTH]: true, [NAME]: user, vcGateGuest: false });
    } catch {}
    card.classList.add("exit-to-welcome");
    setTimeout(() => showWelcome(user), 260);
  }

  function finishWelcome() {
    if (!welcoming) return;
    welcoming = false;
    clearTimeout(welcomeTimer);
    welcomeTimer = 0;
    const stage = root && root.querySelector(".vcg-welcome");
    if (stage) stage.classList.add("out");
    setUnlocked(true);
    close();
  }

  function showWelcome(name) {
    if (!root) { setUnlocked(true); close(); return; }
    welcoming = true;

    const oldCard = root.querySelector("#vcg-card");
    if (oldCard) oldCard.remove();

    // trigger a synchronized canvas wave + crisp minimal burst
    const cx = window.innerWidth / 2;
    const cy = window.innerHeight / 2;
    const diag = Math.hypot(cx, cy) + 80;
    addRipple(cx, cy, diag, 11.5, 1.3, true);
    setTimeout(() => addRipple(cx, cy, diag * 0.85, 8.5, 0.75, false), 180);
    emitSparks(cx, cy - 58, 22);

    const stage = document.createElement("div");
    stage.className = "vcg-welcome";
    stage.innerHTML =
      '<div class="vcg-w-emblem">' +
        '<div class="vcg-w-pulse"></div>' +
        '<div class="vcg-w-pulse p2"></div>' +
        '<div class="vcg-w-disc">' +
          '<svg class="vcg-w-svg" viewBox="0 0 72 72" aria-hidden="true">' +
            '<circle class="vcg-w-ring" cx="36" cy="36" r="32"/>' +
            '<path class="vcg-w-tick" d="M23 37.5 31.5 46 49 27"/>' +
          '</svg>' +
        '</div>' +
      '</div>' +
      '<div class="vcg-w-mask"><div class="vcg-w-title">Welcome, <span>' + esc(name) + '</span></div></div>' +
      '<div class="vcg-w-mask"><div class="vcg-w-sub">Ready to win?</div></div>' +
      '<div class="vcg-w-bar"><i></i></div>';
    stage.onclick = finishWelcome;
    root.appendChild(stage);

    clearTimeout(welcomeTimer);
    welcomeTimer = setTimeout(finishWelcome, 3050);
  }

  function attempt() {
    const card = root.querySelector("#vcg-card");
    const u = card.querySelector("#vcg-u").value.trim();
    const p = card.querySelector("#vcg-p").value;
    const btn = card.querySelector("#vcg-submit");

    if (u.toLowerCase() === USER.toLowerCase() && p === PASS) {
      authed = true; user = USER;
      try { chrome.storage.local.set({ [AUTH]: true, [NAME]: USER, vcGateGuest: false }); } catch {}
      btn.classList.add("ok");
      btn.disabled = true;
      btn.innerHTML = ICON_CHECK + "<span>Signed in</span>";
      card.querySelector("#vcg-msg").classList.remove("on");
      setTimeout(() => {
        card.classList.add("exit-to-welcome");
        setTimeout(() => showWelcome(user), 280);
      }, 240);
      return;
    }

    showMsg(card, !u || !p ? "Fill in both fields." : "Wrong username or password.", false);
    card.classList.remove("shake");
    void card.offsetWidth;
    card.classList.add("shake");
    const pw = card.querySelector("#vcg-p");
    pw.value = ""; pw.focus();
  }

  function signOut() {
    authed = false; user = ""; avatar = "";
    try {
      chrome.storage.local.set({
        [AUTH]: false, [NAME]: "",
        vcGateProvider: "", vcGateEmail: "", vcGateAvatar: ""
      });
    } catch {}
    setUnlocked(false);
    close();
    setTimeout(open, 280);
  }

  function skip() {
    try { sessionStorage.setItem(SKIP, "1"); } catch {}
    try { chrome.storage.local.set({ vcGateGuest: true }); } catch {}
    checkGuestAccess((allowed) => {
      if (!allowed) {
        setUnlocked(false);
        if (root) paintCard();
        return;
      }
      setUnlocked(true);
      close();
    });
  }

  function open() {
    if (isOpen || !document.body) return;
    isOpen = true;
    welcoming = false;
    injectCSS();
    setUnlocked(false);
    if (chip) chip.style.display = "none";
    document.documentElement.style.overflow = "hidden";

    root = document.createElement("div");
    root.id = "vcg-root";
    root.innerHTML =
      '<canvas id="vcg-canvas"></canvas>' +
      '<div class="vcg-card" id="vcg-card" role="dialog" aria-modal="true" aria-label="Sign in"></div>';
    document.body.appendChild(root);

    canvas = root.querySelector("#vcg-canvas");
    ctx = canvas.getContext("2d");
    ripples.length = 0;
    sparks.length = 0;
    ptr.active = false;
    resizeCanvas();

    paintCard();
    window.addEventListener("resize", resizeCanvas);
    window.addEventListener("pointermove", onPointerMove, true);
    document.addEventListener("pointerleave", onPointerLeave, true);
    window.addEventListener("keydown", onKey, true);
    root.addEventListener("pointerdown", onRootDown);
    raf = requestAnimationFrame(drawFrame);
  }

  function close() {
    if (!isOpen) return;
    isOpen = false;
    welcoming = false;
    clearTimeout(noticeTimer);
    clearTimeout(welcomeTimer);
    welcomeTimer = 0;
    cancelAnimationFrame(raf);
    raf = 0;
    window.removeEventListener("resize", resizeCanvas);
    window.removeEventListener("pointermove", onPointerMove, true);
    document.removeEventListener("pointerleave", onPointerLeave, true);
    window.removeEventListener("keydown", onKey, true);
    document.documentElement.style.overflow = "";
    if (root) {
      root.classList.add("vcg-out");
      const r = root;
      setTimeout(() => r.remove(), 580);
    }
    root = null;
    canvas = null;
    ctx = null;
    updateChip();
  }

  function onKey(e) {
    if (welcoming) {
      if (e.key === "Escape" || e.key === "Enter" || e.key === " ") {
        e.preventDefault(); e.stopPropagation(); finishWelcome();
      }
      return;
    }
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); skip(); }
    e.stopPropagation();
  }

  function updateChip() {
    if (!document.body) return;
    if (!chip) {
      chip = document.createElement("div");
      chip.id = "vcg-chip";
      chip.onclick = open;
      document.body.appendChild(chip);
    }
    chip.innerHTML = authed
      ? (avatar
          ? '<img class="av" src="' + esc(avatar) + '" alt="" referrerpolicy="no-referrer">'
          : '<span class="d"></span>') + '<span>' + esc(user) + '</span>'
      : '<span class="d off"></span><span>Sign in</span>';
    chip.style.display = isOpen ? "none" : "flex";
    chip.classList.remove("dim");
    clearTimeout(chipTimer);
    if (authed) chipTimer = setTimeout(() => chip && chip.classList.add("dim"), 5000);
  }

  function boot() {
    if (!document.body) { document.addEventListener("DOMContentLoaded", boot, { once: true }); return; }
    injectCSS();
    let skipped = false;
    try { skipped = sessionStorage.getItem(SKIP) === "1"; } catch {}
    if (ALWAYS_PROMPT || (!authed && !skipped)) {
      setUnlocked(false);
      open();
    } else {
      setUnlocked(true);
      updateChip();
    }
  }

  try {
    chrome.storage.local.get([AUTH, NAME, "vcGateAvatar"], (v) => {
      if (ALWAYS_PROMPT) {
        authed = false;
        user = "";
        avatar = "";
      } else {
        authed = !!v?.[AUTH];
        user = v?.[NAME] || (authed ? USER : "");
        avatar = authed ? (v?.vcGateAvatar || "") : "";
      }
      boot();
    });
  } catch {
    boot();
  }

  let observedGuestGame = "";
  setInterval(() => {
    let skipped = false;
    try { skipped = sessionStorage.getItem(SKIP) === "1"; } catch {}
    if (authed || !skipped) return;
    const gameId = currentGameId();
    if (!gameId || gameId === observedGuestGame) return;
    observedGuestGame = gameId;
    checkGuestAccess((allowed) => {
      if (allowed) {
        setUnlocked(true);
        return;
      }
      setUnlocked(false);
      if (!isOpen) open();
      else if (root) paintCard();
    });
  }, 500);

  chrome.runtime.onMessage.addListener((m, _s, reply) => {
    if (m.type === "gate-open") { open(); reply({ ok: true }); return true; }
    if (m.type === "gate-signout") { signOut(); reply({ ok: true }); return true; }
    if (m.type === "gate-state") { reply({ authed, user }); return true; }
  });

  window.__vcGateOpen = open;
})();
