const s = document.getElementById("s");
const acctName = document.getElementById("acctName");
const authBtn = document.getElementById("auth");

async function toTab(type) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return null;
  if (tab.url && !/^https:\/\/(www\.)?chess\.com\//.test(tab.url)) return null;
  try { return await chrome.tabs.sendMessage(tab.id, { type }); }
  catch { return null; }
}

let authed = false;

async function refresh() {
  const r = await toTab("gate-state");
  if (!r) {
    authed = false;
    acctName.textContent = "open chess.com to sign in";
    acctName.classList.remove("on");
    authBtn.textContent = "—";
    authBtn.disabled = true;
    authBtn.classList.remove("out");
    return;
  }
  authed = !!r.authed;
  acctName.textContent = authed ? (r.user || "signed in") : "not signed in";
  acctName.classList.toggle("on", authed);
  authBtn.textContent = authed ? "Sign out" : "Sign in";
  authBtn.classList.toggle("out", authed);
  authBtn.disabled = false;
}

authBtn.onclick = async () => {
  await toTab(authed ? "gate-signout" : "gate-open");
  if (!authed) return window.close();
  refresh();
};

chrome.storage.local.get({ enabled: true }, (v) => {
  document.getElementById("on").textContent = v.enabled ? "Overlay: ON" : "Overlay: OFF";
});
document.getElementById("on").onclick = async () => {
  const { enabled } = await chrome.storage.local.get({ enabled: true });
  await chrome.storage.local.set({ enabled: !enabled });
  document.getElementById("on").textContent = !enabled ? "Overlay: ON" : "Overlay: OFF";
};
document.getElementById("an").onclick = () =>
  chrome.tabs.query({ active: true, currentWindow: true }, ([t]) =>
    t && chrome.tabs.sendMessage(t.id, { type: "analyze-now" }).catch(() => {}));
document.getElementById("opt").onclick = () => chrome.runtime.openOptionsPage();

refresh();
chrome.runtime.sendMessage({ type: "ping" }, (r) => {
  const ok = !!r?.ok;
  s.textContent = ok ? "server online" : "server offline — " + (r?.error || "?");
  s.style.color = ok ? "#34c77b" : "#e5534b";
  const d1 = document.getElementById("dot");
  const d2 = document.getElementById("footDot");
  if (d1) d1.className = "status-dot " + (ok ? "ok" : "bad");
  if (d2) d2.className = "status-dot " + (ok ? "ok" : "bad");
});