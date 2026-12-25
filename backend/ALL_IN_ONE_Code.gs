/**
 * auth.gs — Token resolution & privacy boundaries.
 * Phase 1 defaults to 'primary'. In Phase 2, add USER_TOKENS JSON to Script Properties:
 * Example: {"my-secret-pin": "husband", "wife-secret-pin": "wife"}
 */
function resolveUserId(token) {
  const raw = PropertiesService.getScriptProperties().getProperty("USER_TOKENS");
  if (!raw) {
    return String(token || "primary").trim() || "primary";
  }
  const map = JSON.parse(raw);
  const userId = map[String(token || "").trim()];
  if (!userId) {
    throw new Error("INVALID_TOKEN: Unrecognized user token.");
  }
  return userId;
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function okResponse(data) {
  return jsonResponse({
    status: "ok",
    data: data,
    meta: { serverTime: new Date().toISOString() }
  });
}

function errorResponse(code, message) {
  return jsonResponse({
    status: "error",
    code: code,
    message: message,
    meta: { serverTime: new Date().toISOString() }
  });
}

/**
 * db.gs — Sheet schema bootstrap, idempotent upserts, and LockService helpers.
 */
const SCHEMA = {
  MoodLogs:  ["user_id", "date", "score", "tags_json", "note", "updated_at"],
  HabitDefs: ["user_id", "habit_id", "name", "emoji", "start_date", "target_days", "active", "updated_at"],
  HabitLogs: ["user_id", "date", "habit_id", "completed", "updated_at"]
};

function getSheet(name) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(SCHEMA[name]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function formatDateCell(val, displayVal) {
  const disp = String(displayVal || "").trim();
  const dispIso = disp.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:$|T|\s)/);
  if (dispIso) {
    return dispIso[1] + "-" + ("0" + dispIso[2]).slice(-2) + "-" + ("0" + dispIso[3]).slice(-2);
  }

  if (Object.prototype.toString.call(val) === "[object Date]" && !isNaN(val.getTime())) {
    const tz = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
    return Utilities.formatDate(val, tz, "yyyy-MM-dd");
  }

  const raw = String(val || "").trim();
  const rawIso = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:$|T|\s)/);
  if (rawIso) {
    return rawIso[1] + "-" + ("0" + rawIso[2]).slice(-2) + "-" + ("0" + rawIso[3]).slice(-2);
  }

  const candidate = disp || raw;
  if (!candidate) return "";
  const withYear = /\b\d{4}\b/.test(candidate)
    ? candidate
    : candidate.replace(/^[A-Za-z]{3,9},?\s+/, "") + ", " + new Date().getFullYear();
  const parsed = new Date(withYear);
  if (!isNaN(parsed.getTime())) {
    const tz = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
    return Utilities.formatDate(parsed, tz, "yyyy-MM-dd");
  }
  return candidate;
}

function normalizeDate(val) {
  return formatDateCell(val, "");
}

function getUserProfilesMap() {
  const raw = PropertiesService.getScriptProperties().getProperty("USER_PROFILES");
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (e) {
    return {};
  }
}

function withWriteLock(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function readUserData(userId, includePrivate) {
  // 1. Moods (deduplicated by normalized YYYY-MM-DD, latest row wins, sorted chronologically)
  const moodRange = getSheet("MoodLogs").getDataRange();
  const moodRows = moodRange.getValues().slice(1);
  const moodDisplays = moodRange.getDisplayValues().slice(1);
  const moodMap = {};
  for (let i = 0; i < moodRows.length; i++) {
    const r = moodRows[i];
    const dr = moodDisplays[i] || [];
    if (String(r[0]) !== userId || (!r[1] && !dr[1])) continue;
    const d = formatDateCell(r[1], dr[1]);
    const score = Number(r[2]);
    if (!d || isNaN(score) || score < 1 || score > 10) continue;

    if (includePrivate) {
      let tags = [];
      try { tags = r[3] ? JSON.parse(r[3]) : []; } catch (e) { tags = []; }
      moodMap[d] = {
        date: d,
        score: score,
        tags: Array.isArray(tags) ? tags : [],
        note: String(r[4] || "")
      };
    } else {
      // Strict privacy boundary: partner moods never expose notes or tags
      moodMap[d] = { date: d, score: score };
    }
  }
  const moods = Object.keys(moodMap)
    .sort()
    .map(function (k) { return moodMap[k]; });

  // 2. Habit Definitions (deduplicated by habit_id, latest row wins)
  const defRange = getSheet("HabitDefs").getDataRange();
  const defRows = defRange.getValues().slice(1);
  const defDisplays = defRange.getDisplayValues().slice(1);
  const habitMap = {};
  const habitOrder = [];
  for (let i = 0; i < defRows.length; i++) {
    const r = defRows[i];
    const dr = defDisplays[i] || [];
    if (String(r[0]) !== userId || !r[1]) continue;
    const hid = String(r[1]);
    if (!habitMap[hid]) habitOrder.push(hid);
    habitMap[hid] = {
      id: hid,
      name: String(r[2]),
      emoji: String(r[3] || "✨"),
      startDate: formatDateCell(r[4], dr[4]),
      targetDays: Number(r[5] || 0),
      active: r[6] !== false && String(r[6]).toLowerCase() !== "false"
    };
  }
  const habits = habitOrder.map(function (hid) { return habitMap[hid]; });

  // 3. Habit Logs (normalized YYYY-MM-DD keys, deduplicated cleanly)
  const logRange = getSheet("HabitLogs").getDataRange();
  const logRows = logRange.getValues().slice(1);
  const logDisplays = logRange.getDisplayValues().slice(1);
  const habitLogs = {};
  for (let i = 0; i < logRows.length; i++) {
    const r = logRows[i];
    const dr = logDisplays[i] || [];
    if (String(r[0]) !== userId || (!r[1] && !dr[1]) || !r[2]) continue;
    const d = formatDateCell(r[1], dr[1]);
    if (!d) continue;
    const hid = String(r[2]);
    const done = r[3] === true || String(r[3]).trim().toLowerCase() === "true";
    if (!habitLogs[d]) habitLogs[d] = {};
    habitLogs[d][hid] = done;
  }

  return { moods: moods, habits: habits, habitLogs: habitLogs };
}

function readAllForUser(userId) {
  const own = readUserData(userId, true);
  const profiles = getUserProfilesMap();
  const meCfg = profiles[userId] || {};
  const profile = {
    userId: userId,
    name: String(meCfg.name || userId)
  };

  let partner = null;
  const partnerId = meCfg.partnerId ? String(meCfg.partnerId).trim() : "";
  if (partnerId) {
    const partnerCfg = profiles[partnerId] || {};
    const partnerData = readUserData(partnerId, false);
    partner = {
      userId: partnerId,
      name: String(partnerCfg.name || partnerId),
      moods: partnerData.moods,
      habits: partnerData.habits,
      habitLogs: partnerData.habitLogs
    };
  }

  return {
    moods: own.moods,
    habits: own.habits,
    habitLogs: own.habitLogs,
    profile: profile,
    partner: partner
  };
}

function upsertMood(userId, p) {
  const date = normalizeDate(p.date);
  const score = Number(p.score);
  if (!date || isNaN(score) || score < 1 || score > 10) {
    throw new Error("Invalid mood date or score (1-10).");
  }
  const tagsJson = JSON.stringify(Array.isArray(p.tags) ? p.tags : []);
  const note = String(p.note || "").trim();
  const now = new Date().toISOString();

  return withWriteLock(() => {
    const sheet = getSheet("MoodLogs");
    const range = sheet.getDataRange();
    const rows = range.getValues();
    const displays = range.getDisplayValues();
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]) === userId && formatDateCell(rows[i][1], (displays[i] || [])[1]) === date) {
        sheet.getRange(i + 1, 3, 1, 4).setValues([[score, tagsJson, note, now]]);
        return { action: "updated", date };
      }
    }
    sheet.appendRow([userId, date, score, tagsJson, note, now]);
    return { action: "created", date };
  });
}

function upsertHabitDef(userId, p) {
  const id = String(p.id || "").trim();
  const name = String(p.name || "").trim();
  if (!id || !name) throw new Error("Habit id and name are required.");
  const emoji = String(p.emoji || "✨");
  const startDate = normalizeDate(p.startDate);
  const targetDays = Number(p.targetDays || 0);
  const active = p.active !== false;
  const now = new Date().toISOString();

  return withWriteLock(() => {
    const sheet = getSheet("HabitDefs");
    const rows = sheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]) === userId && String(rows[i][1]) === id) {
        sheet.getRange(i + 1, 3, 1, 6).setValues([[name, emoji, startDate, targetDays, active, now]]);
        return { action: "updated", id };
      }
    }
    sheet.appendRow([userId, id, name, emoji, startDate, targetDays, active, now]);
    return { action: "created", id };
  });
}

function archiveHabitDef(userId, habitId) {
  const now = new Date().toISOString();
  return withWriteLock(() => {
    const sheet = getSheet("HabitDefs");
    const rows = sheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]) === userId && String(rows[i][1]) === String(habitId)) {
        sheet.getRange(i + 1, 7, 1, 2).setValues([[false, now]]);
        return { action: "archived", id: habitId };
      }
    }
    return { action: "not_found", id: habitId };
  });
}

function upsertHabitLog(userId, p) {
  const date = normalizeDate(p.date);
  const habitId = String(p.habitId || "").trim();
  const completed = Boolean(p.completed);
  if (!date || !habitId) throw new Error("date and habitId are required.");
  const now = new Date().toISOString();

  return withWriteLock(() => {
    const sheet = getSheet("HabitLogs");
    const range = sheet.getDataRange();
    const rows = range.getValues();
    const displays = range.getDisplayValues();
    for (let i = 1; i < rows.length; i++) {
      if (
        String(rows[i][0]) === userId &&
        formatDateCell(rows[i][1], (displays[i] || [])[1]) === date &&
        String(rows[i][2]) === habitId
      ) {
        sheet.getRange(i + 1, 4, 1, 2).setValues([[completed, now]]);
        return { action: "updated", date, habitId, completed };
      }
    }
    sheet.appendRow([userId, date, habitId, completed, now]);
    return { action: "created", date, habitId, completed };
  });
}

/**
 * Code.gs — Tandem API Entry Point & Action Router
 */
function doGet(e) {
  try {
    const params = (e && e.parameter) || {};
    const action = params.action || "syncAll";
    const userId = resolveUserId(params.token);

    if (action === "syncAll") {
      return okResponse(readAllForUser(userId));
    }
    return errorResponse("UNKNOWN_ACTION", "Unsupported GET action: " + action);
  } catch (err) {
    return errorResponse("SERVER_ERROR", err.message);
  }
}

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents || "{}");
    const action = body.action;
    const userId = resolveUserId(body.token);
    const payload = body.payload || {};

    switch (action) {
      case "logMood":
        return okResponse(upsertMood(userId, payload));
      case "saveHabitDef":
        return okResponse(upsertHabitDef(userId, payload));
      case "archiveHabitDef":
        return okResponse(archiveHabitDef(userId, payload.id));
      case "toggleHabit":
        return okResponse(upsertHabitLog(userId, payload));
      default:
        return errorResponse("UNKNOWN_ACTION", "Unsupported POST action: " + action);
    }
  } catch (err) {
    return errorResponse("SERVER_ERROR", err.message);
  }
}
