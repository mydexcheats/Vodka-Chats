const url = document.getElementById("url"),
      tok = document.getElementById("tok"),
      s = document.getElementById("s"),
      toggleTok = document.getElementById("toggleTok");

const EYE_OPEN = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z"/><circle cx="12" cy="12" r="2.8"/></svg>';
const EYE_OFF = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.7 5.6A10.6 10.6 0 0 1 12 5.5c6.4 0 10 6.5 10 6.5a18.2 18.2 0 0 1-3.1 4"/><path d="M6.6 6.7C3.8 8.5 2 12 2 12s3.6 6.5 10 6.5a10 10 0 0 0 5.3-1.5"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/><path d="m3 3 18 18"/></svg>';

const DEFAULT_URL = "https://chewing-nucleus-existing.ngrok-free.dev";
const DEFAULT_TOKEN = "sj6D2boz5UlkBqezRG9CRlWz";

chrome.storage.local.get(null, (v) => {
  const storedUrl = v.serverUrl || "";
  const serverUrl = !storedUrl || storedUrl.includes("trycloudflare.com")
    ? DEFAULT_URL
    : storedUrl;
  const token = v.token || DEFAULT_TOKEN;
  url.value = serverUrl;
  tok.value = token;
  if (serverUrl !== storedUrl || token !== v.token) {
    chrome.storage.local.set({ serverUrl, token });
  }
});

toggleTok.onclick = () => {
  const show = tok.type === "password";
  tok.type = show ? "text" : "password";
  toggleTok.innerHTML = show ? EYE_OFF : EYE_OPEN;
  toggleTok.setAttribute("aria-label", show ? "Hide token" : "Show token");
  toggleTok.title = show ? "Hide token" : "Show token";
  tok.focus();
};

function setStatus(text, ok) {
  s.textContent = text;
  s.style.color = ok ? "#34c77b" : "#f28f8f";
  s.style.borderColor = ok ? "#214a34" : "#412226";
  s.style.background = ok ? "#112018" : "#221315";
}

document.getElementById("save").onclick = async () => {
  await chrome.storage.local.set({ serverUrl: url.value.trim(), token: tok.value.trim() });
  setStatus("Settings saved.", true);
};

document.getElementById("test").onclick = async () => {
  await chrome.storage.local.set({ serverUrl: url.value.trim(), token: tok.value.trim() });
  chrome.runtime.sendMessage({ type: "ping" }, (r) => {
    const ok = !!r?.ok;
    setStatus(ok ? "Server reachable." : "Connection failed: " + (r?.error || "?"), ok);
  });
};
