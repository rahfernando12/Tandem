import { getProfileMeta } from "./config.js";
import { state, persistState, sanitizeStateDates, normalizeDateStr } from "./state.js";

let statusHandler = () => {};
let errorHandler = () => {};

export function bindApiCallbacks(onStatus, onError) {
  statusHandler = onStatus;
  errorHandler = onError;
}

export async function syncAllFromBackend(options = {}) {
  const { suppressBanner = false, expectedUserId = null } = options;
  state.lastSyncError = null;

  if (!state.scriptUrl) {
    state.lastSyncError = "Please enter your Google Sheets /exec URL.";
    statusHandler("", "Local");
    return false;
  }
  statusHandler("syncing", "Syncing");
  if (!suppressBanner) errorHandler(null);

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

    // Verify selected profile matches backend profile.userId during sign-in
    if (expectedUserId && data.profile && data.profile.userId) {
      const actualUid = String(data.profile.userId).trim();
      if (actualUid.toLowerCase() !== String(expectedUserId).trim().toLowerCase()) {
        const ownerMeta = getProfileMeta(actualUid);
        state.lastSyncError = `That PIN belongs to ${ownerMeta.name} — select ${ownerMeta.name} or check your PIN.`;
        statusHandler("", "Local");
        return false;
      }
    }

    if (Array.isArray(data.moods)) {
      state.moods = data.moods;
    }
    if (Array.isArray(data.habits)) {
      if (data.habits.length > 0 || expectedUserId) {
        state.habits = data.habits;
      }
    }
    if (data.habitLogs && typeof data.habitLogs === "object") {
      state.habitLogs = data.habitLogs;
    }

    if (data.profile && typeof data.profile === "object") {
      const uid = String(data.profile.userId || expectedUserId || state.userToken || "primary").trim() || "primary";
      const meta = getProfileMeta(uid);
      const rawName = String(data.profile.name || "").trim();
      state.profile = {
        name: (!rawName || rawName.toLowerCase() === "you") ? meta.name : rawName,
        userId: uid
      };
    } else if (expectedUserId) {
      const meta = getProfileMeta(expectedUserId);
      state.profile = { name: meta.name, userId: meta.userId };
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
        normalizedPartnerLogs[cleanDate] = normalizedPartnerLogs[cleanDate] || {};
        for (const [hid, done] of Object.entries(logMap)) {
          if (!hid) continue;
          normalizedPartnerLogs[cleanDate][String(hid)] = done === true || String(done).trim().toLowerCase() === "true";
        }
      }

      const partnerUid = data.partner.userId ? String(data.partner.userId).trim() : "";
      const partnerMeta = partnerUid ? getProfileMeta(partnerUid) : null;
      const rawPartnerName = String(data.partner.name || "").trim();

      state.partner = {
        name: rawPartnerName || (partnerMeta ? partnerMeta.name : "Partner"),
        userId: partnerUid,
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
    const msg = err && err.message ? err.message : "Network error";
    state.lastSyncError = msg.includes("INVALID_TOKEN")
      ? "Invalid PIN — please check your PIN and try again."
      : `Could not reach Google Sheet (${msg}).`;
    if (!suppressBanner) {
      errorHandler(`Could not reach Google Sheet (${msg}). Using local device cache.`);
    }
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
