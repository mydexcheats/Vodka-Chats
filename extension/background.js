const DEF = {
  serverUrl: "https://chewing-nucleus-existing.ngrok-free.dev",
  token: ""
};
const PORT = 8766;
const DISCORD_CLIENT_ID = "1583588277003485196";

const get = async () => ({ ...DEF, ...(await chrome.storage.local.get(DEF)) });

function norm(u) {
  u = (u || "").trim().replace(/\/+$/, "");
  if (!u) return `http://127.0.0.1:${PORT}`;
  if (!/^https?:\/\//i.test(u)) u = "https://" + u;
  if (/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(u)) {
    u = u.replace(/:\d+$/, "") + ":" + PORT;
  }
  return u;
}

async function withRetry(fn, tries = 2) {
  let last;
  for (let i = 0; i < tries; i++) {
    try { return await fn(); } catch (e) { last = e; await new Promise(r => setTimeout(r, 400)); }
  }
  throw last;
}

function randomState() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function discordSignIn() {
  if (!chrome.identity || !chrome.identity.launchWebAuthFlow) {
    throw new Error("chrome.identity unavailable — reload the extension");
  }
  const redirectUri = chrome.identity.getRedirectURL();
  const state = randomState();
  console.log("[VodkaCheats bg] Discord redirect URI:", redirectUri);

  const authUrl = new URL("https://discord.com/oauth2/authorize");
  authUrl.searchParams.set("client_id", DISCORD_CLIENT_ID);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "token");
  authUrl.searchParams.set("scope", "identify email");
  authUrl.searchParams.set("state", state);

  const responseUrl = await new Promise((resolve, reject) => {
    chrome.identity.launchWebAuthFlow(
      { url: authUrl.toString(), interactive: true },
      (res) => {
        if (chrome.runtime.lastError) {
          return reject(new Error(chrome.runtime.lastError.message || "sign-in cancelled"));
        }
        if (!res) return reject(new Error("no response from Discord"));
        resolve(res);
      }
    );
  });

  const hash = responseUrl.split("#")[1] || "";
  const params = new URLSearchParams(hash);
  const err = params.get("error");
  if (err) throw new Error(params.get("error_description") || err.replace(/_/g, " "));
  if (params.get("state") !== state) throw new Error("invalid OAuth state");

  const accessToken = params.get("access_token");
  if (!accessToken) throw new Error("missing access token from Discord");

  const infoRes = await fetch("https://discord.com/api/users/@me", {
    headers: { Authorization: "Bearer " + accessToken },
  });
  if (!infoRes.ok) throw new Error("failed to load Discord profile (" + infoRes.status + ")");
  const info = await infoRes.json();

  const picture = info.avatar
    ? `https://cdn.discordapp.com/avatars/${info.id}/${info.avatar}.png?size=128`
    : "";
  const user = {
    name: info.global_name || info.username || "Player",
    username: info.username || "",
    email: info.email || "",
    picture,
  };
  await chrome.storage.local.set({
    vcGateAuthed: true,
    vcGateUser: user.name,
    vcGateProvider: "discord",
    vcGateEmail: user.email,
    vcGateAvatar: user.picture,
  });
  return { user, redirectUri };
}

chrome.runtime.onMessage.addListener((m, _s, reply) => {
  if (m.type === "oauth-discord") {
    discordSignIn()
      .then((res) => reply({ ok: true, ...res }))
      .catch((e) => {
        const redirectUri = chrome.identity?.getRedirectURL?.() || "";
        console.log("[VodkaCheats bg] Discord OAuth error:", String(e));
        reply({ ok: false, error: e.message || String(e), redirectUri });
      });
    return true;
  }
  if (m.type === "ping") {
    (async () => {
      const c = await get();
      const url = norm(c.serverUrl);
      try {
        const r = await withRetry(() => fetch(url + "/health", {
          cache: "no-store",
          headers: { "ngrok-skip-browser-warning": "true" }
        }));
        console.log("[VodkaCheats bg] ping", url, r.status);
        reply({ ok: r.ok, status: r.status });
      } catch (e) {
        console.log("[VodkaCheats bg] ping failed", url, String(e));
        reply({ ok: false, error: "unreachable: " + url });
      }
    })();
    return true;
  }
  if (m.type === "analyze") {
    (async () => {
      const c = await get();
      const url = norm(c.serverUrl);
      if (!c.token) {
        console.log("[VodkaCheats bg] no token set");
        return reply({ ok: false, error: "no token — set it in extension options" });
      }
      try {
        const r = await withRetry(() =>
          fetch(url + "/bestmove", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-Token": c.token,
              "ngrok-skip-browser-warning": "true"
            },
            body: JSON.stringify(m.payload),
          })
        );
        const data = await r.json().catch(() => ({}));
        console.log("[VodkaCheats bg] POST", url + "/bestmove", r.status, data.error || data.bestmove);
        if (!r.ok) return reply({ ok: false, error: data.error || "http " + r.status });
        reply({ ok: true, data });
      } catch (e) {
        console.log("[VodkaCheats bg] POST failed", String(e));
        reply({ ok: false, error: "unreachable: " + url });
      }
    })();
    return true;
  }
  if (m.type === "review-pgn") {
    (async () => {
      const c = await get();
      const url = norm(c.serverUrl);
      if (!c.token) return reply({ ok: false, error: "no token — set it in extension options" });
      try {
        const r = await fetch(url + "/review", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Token": c.token,
            "ngrok-skip-browser-warning": "true"
          },
          body: JSON.stringify({ pgn: m.pgn || "" })
        });
        const data = await r.json().catch(() => ({}));
        if (!r.ok) return reply({ ok: false, error: data.error || "http " + r.status });
        reply({ ok: true, moves: data.moves || [] });
      } catch (e) {
        reply({ ok: false, error: "unreachable: " + url });
      }
    })();
    return true;
  }
});
