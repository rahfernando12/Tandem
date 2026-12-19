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

function normalizeDate(val) {
  if (val instanceof Date) {
    const tz = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
    return Utilities.formatDate(val, tz, "yyyy-MM-dd");
  }
  return String(val || "").trim();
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

function readAllForUser(userId) {
  // 1. Moods
  const moodRows = getSheet("MoodLogs").getDataRange().getValues().slice(1);
  const moods = [];
  for (let i = 0; i < moodRows.length; i++) {
    const r = moodRows[i];
    if (String(r[0]) !== userId || !r[1]) continue;
    let tags = [];
    try { tags = r[3] ? JSON.parse(r[3]) : []; } catch (e) { tags = []; }
    moods.push({
      date: normalizeDate(r[1]),
      score: Number(r[2]),
      tags: tags,
      note: String(r[4] || "")
    });
  }

  // 2. Habit Definitions
  const defRows = getSheet("HabitDefs").getDataRange().getValues().slice(1);
  const habits = [];
  for (let i = 0; i < defRows.length; i++) {
    const r = defRows[i];
    if (String(r[0]) !== userId || !r[1]) continue;
    habits.push({
      id: String(r[1]),
      name: String(r[2]),
      emoji: String(r[3] || "✨"),
      startDate: normalizeDate(r[4]),
      targetDays: Number(r[5] || 0),
      active: r[6] !== false && String(r[6]).toLowerCase() !== "false"
    });
  }

  // 3. Habit Logs
  const logRows = getSheet("HabitLogs").getDataRange().getValues().slice(1);
  const habitLogs = {};
  for (let i = 0; i < logRows.length; i++) {
    const r = logRows[i];
    if (String(r[0]) !== userId || !r[1] || !r[2]) continue;
    const d = normalizeDate(r[1]);
    const hid = String(r[2]);
    const done = r[3] === true || String(r[3]).toLowerCase() === "true";
    if (!habitLogs[d]) habitLogs[d] = {};
    habitLogs[d][hid] = done;
  }

  return { moods, habits, habitLogs };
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
    const rows = sheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]) === userId && normalizeDate(rows[i][1]) === date) {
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
    const rows = sheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (
        String(rows[i][0]) === userId &&
        normalizeDate(rows[i][1]) === date &&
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
