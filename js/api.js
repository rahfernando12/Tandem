import { state, persistState, sanitizeStateDates } from "./state.js";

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
    const url = `${state.scriptUrl}${sep}action=syncAll&token=${encodeURIComponent(state.userToken)}`;
    const res = await fetch(url);
    const json = await res.json();
    if (json.status !== "ok") throw new Error(json.message || "Sync failed");

    if (Array.isArray(json.data.moods)) {
      state.moods = json.data.moods;
    }
    if (Array.isArray(json.data.habits) && json.data.habits.length > 0) {
      state.habits = json.data.habits;
    }
    if (json.data.habitLogs && typeof json.data.habitLogs === "object") {
      state.habitLogs = json.data.habitLogs;
    }
    sanitizeStateDates();
    persistState();
    statusHandler("connected", "Synced");
    return true;
  } catch (err) {
    statusHandler("error", "Offline");
    errorHandler("Could not reach Google Sheet. Using local device cache.");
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
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        action,
        token: state.userToken,
        payload
      })
    });
    const json = await res.json();
    if (json.status !== "ok") throw new Error(json.message || "Write failed");
    statusHandler("connected", "Synced");
    return json;
  } catch (err) {
    statusHandler("error", "Sync Err");
    errorHandler("Saved on your phone, but Google Sheets sync failed.");
    return { status: "error", message: err.message };
  }
}
