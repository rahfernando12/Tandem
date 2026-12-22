import { state, persistState, sanitizeStateDates, normalizeDateStr } from "./state.js";

let statusHandler = () => {};
let errorHandler = () => {};

export function bindApiCallbacks(onStatus, onError) {
  statusHandler = onStatus;
  errorHandler = onError;
}

export async function syncAllFromBackend() {
  if (!state.scriptUrl) {
    statusHandler("", "Local");
    return false;
  }
  statusHandler("syncing", "Syncing");
  errorHandler(null);

  try {
    const sep = state.scriptUrl.includes("?") ? "&" : "?";
    const url = `${state.scriptUrl}${sep}action=syncAll&token=${encodeURIComponent(state.userToken)}&_ts=${Date.now()}`;
    const res = await fetch(url, {
      method: "GET",
      redirect: "follow",
      cache: "no-store"
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (json.status !== "ok") throw new Error(json.message || "Sync failed");

    const data = json.data || {};

    if (Array.isArray(data.moods)) {
      state.moods = data.moods;
    }
    if (Array.isArray(data.habits) && data.habits.length > 0) {
      state.habits = data.habits;
    }
    if (data.habitLogs && typeof data.habitLogs === "object") {
      state.habitLogs = data.habitLogs;
    }

    if (data.profile && typeof data.profile === "object") {
      state.profile = {
        name: String(data.profile.name || "You").trim() || "You",
        userId: String(data.profile.userId || state.userToken || "primary").trim() || "primary"
      };
    }

    if (data.partner && typeof data.partner === "object") {
      const normalizedPartnerMoods = Array.isArray(data.partner.moods)
        ? data.partner.moods.map((m) => ({
            date: normalizeDateStr(m && m.date),
            score: Number(m && m.score)
          }))
        : [];

      const normalizedPartnerLogs = {};
      for (const [rawDate, logMap] of Object.entries(data.partner.habitLogs || {})) {
        const cleanDate = normalizeDateStr(rawDate);
        if (!cleanDate || !logMap || typeof logMap !== "object") continue;
        normalizedPartnerLogs[cleanDate] = { ...(normalizedPartnerLogs[cleanDate] || {}), ...logMap };
      }

      state.partner = {
        name: String(data.partner.name || "Partner").trim() || "Partner",
        moods: normalizedPartnerMoods,
        habits: Array.isArray(data.partner.habits) ? data.partner.habits : [],
        habitLogs: normalizedPartnerLogs
      };
    } else if (data.partner === null) {
      state.partner = null;
    }

    sanitizeStateDates();
    persistState();
    statusHandler("connected", "Synced");
    return true;
  } catch (err) {
    console.error("[Tandem] syncAllFromBackend failed:", err);
    statusHandler("error", "Offline");
    const detail = err && err.message ? ` (${err.message})` : "";
    errorHandler(`Could not reach Google Sheet${detail}. Using local device cache.`);
    return false;
  }
}

export async function postAction(action, payload) {
  if (!state.scriptUrl) {
    statusHandler("", "Local");
    return { status: "local" };
  }
  statusHandler("syncing", "Saving");
  errorHandler(null);

  try {
    const res = await fetch(state.scriptUrl, {
      method: "POST",
      redirect: "follow",
      cache: "no-store",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        action,
        token: state.userToken,
        payload
      })
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (json.status !== "ok") throw new Error(json.message || "Write failed");
    statusHandler("connected", "Synced");
    return json;
  } catch (err) {
    console.error(`[Tandem] postAction(${action}) failed:`, err);
    statusHandler("error", "Sync Err");
    const detail = err && err.message ? ` (${err.message})` : "";
    errorHandler(`Saved on your phone, but Google Sheets sync failed${detail}.`);
    return { status: "error", message: err && err.message ? err.message : String(err) };
  }
}
