import { DEFAULT_NAV_ORDER, DEFAULT_SCRIPT_URL, PROFILES, getProfileMeta } from "./config.js";

const KEYS = {
  moods: "tandem_moods_v1",
  habits: "tandem_habit_defs_v1",
  habitLogs: "tandem_habit_logs_v1",
  profile: "tandem_profile_v1",
  partner: "tandem_partner_v1",
  navOrder: "tandem_nav_order_v1",
  scriptUrl: "tandem_script_url_v1",
  userToken: "tandem_user_token_v1",
  signedInProfileId: "tandem_signed_in_profile_v1"
};

const MONTH_INDEX = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12
};

function pad2(n) {
  return String(n).padStart(2, "0");
}

function toBool(val) {
  return val === true || String(val).trim().toLowerCase() === "true";
}

/**
 * Bulletproof date normalizer: converts Date objects, JS Date strings
 * (e.g. "Tue Dec 01 2026 00:00:00 GMT+0300..."), ISO timestamps, YYYY-MM-DD,
 * or yearless truncated strings (e.g. "Fri Dec 25") into a strict local "YYYY-MM-DD" string.
 */
export function normalizeDateStr(val) {
  if (!val) return "";

  if (Object.prototype.toString.call(val) === "[object Date]") {
    if (isNaN(val.getTime())) return "";
    return `${val.getFullYear()}-${pad2(val.getMonth() + 1)}-${pad2(val.getDate())}`;
  }

  const s = String(val).trim();
  if (!s) return "";

  // 1. YYYY-MM-DD or YYYY-M-D or ISO timestamp (YYYY-MM-DDTHH:mm:ss...)
  const isoMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:$|T|\s)/);
  if (isoMatch) {
    return `${isoMatch[1]}-${pad2(Number(isoMatch[2]))}-${pad2(Number(isoMatch[3]))}`;
  }

  const currentYear = new Date().getFullYear();

  // 2. Yearless strings like "Fri Dec 25", "Dec 25", "Thu, Dec 17", "25 Dec"
  if (!/\b\d{4}\b/.test(s)) {
    // e.g. "Fri Dec 25" or "Dec 25"
    const mdy = s.match(/^(?:[A-Za-z]{3,9},?\s+)?([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?$/i);
    if (mdy && MONTH_INDEX[mdy[1].toLowerCase()]) {
      const m = MONTH_INDEX[mdy[1].toLowerCase()];
      const d = Number(mdy[2]);
      if (d >= 1 && d <= 31) return `${currentYear}-${pad2(m)}-${pad2(d)}`;
    }

    // e.g. "Thu 17 Dec" or "25 Dec"
    const dmy = s.match(/^(?:[A-Za-z]{3,9},?\s+)?(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?$/i);
    if (dmy && MONTH_INDEX[dmy[2].toLowerCase()]) {
      const m = MONTH_INDEX[dmy[2].toLowerCase()];
      const d = Number(dmy[1]);
      if (d >= 1 && d <= 31) return `${currentYear}-${pad2(m)}-${pad2(d)}`;
    }

    // Fallback: append current year before Date parsing so it never silently becomes 2001
    const stripped = s.replace(/^[A-Za-z]{3,9},?\s+/, "");
    const parsedWithYear = new Date(`${stripped}, ${currentYear}`);
    if (!isNaN(parsedWithYear.getTime())) {
      return `${parsedWithYear.getFullYear()}-${pad2(parsedWithYear.getMonth() + 1)}-${pad2(parsedWithYear.getDate())}`;
    }
  }

  // 3. Full JS date strings ("Tue Dec 01 2026 00:00:00 GMT+0300...") or other parseable formats
  const parsed = new Date(s);
  if (!isNaN(parsed.getTime())) {
    const y = (parsed.getFullYear() === 2001 && !/\b2001\b/.test(s))
      ? currentYear
      : parsed.getFullYear();
    return `${y}-${pad2(parsed.getMonth() + 1)}-${pad2(parsed.getDate())}`;
  }
  return s;
}

export function todayISO() {
  const d = new Date();
  const offset = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offset).toISOString().slice(0, 10);
}

export function addDays(isoDate, delta) {
  const clean = normalizeDateStr(isoDate) || todayISO();
  const d = new Date(clean + "T12:00:00");
  d.setDate(d.getDate() + delta);
  return d.toISOString().slice(0, 10);
}

export function formatShortDate(isoDate) {
  const clean = normalizeDateStr(isoDate);
  const today = todayISO();
  if (clean === today) return "Today";
  if (clean === addDays(today, -1)) return "Yesterday";
  if (clean === addDays(today, 1)) return "Tomorrow";
  const d = new Date(clean + "T12:00:00");
  if (isNaN(d.getTime())) return clean;
  return d.toLocaleDateString("en-US", { weekday: "short", day: "numeric", month: "short" });
}

export function formatAxisDate(isoDate) {
  const clean = normalizeDateStr(isoDate);
  const d = new Date(clean + "T12:00:00");
  if (isNaN(d.getTime())) return clean.slice(5);
  return d.toLocaleDateString("en-US", { day: "numeric", month: "short" });
}

export function formatTooltipDate(isoDate) {
  const clean = normalizeDateStr(isoDate);
  const d = new Date(clean + "T12:00:00");
  if (isNaN(d.getTime())) return clean;
  const wk = d.toLocaleDateString("en-US", { weekday: "short" });
  const day = d.getDate();
  const mon = d.toLocaleDateString("en-US", { month: "short" });
  return `${wk} ${day} ${mon}`;
}

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function sanitizePartnerData(rawPartner) {
  if (!rawPartner || typeof rawPartner !== "object") return null;

  const moodMap = new Map();
  const rawMoods = Array.isArray(rawPartner.moods) ? rawPartner.moods : [];
  for (const m of rawMoods) {
    const d = normalizeDateStr(m && m.date);
    const score = Number(m && m.score);
    if (!d || isNaN(score) || score < 1 || score > 10) continue;
    // Privacy boundary: partner moods only store date and numeric score (never notes or tags)
    moodMap.set(d, { date: d, score });
  }
  const moods = Array.from(moodMap.values()).sort((a, b) => a.date.localeCompare(b.date));

  const rawHabits = Array.isArray(rawPartner.habits) ? rawPartner.habits : [];
  const habits = rawHabits
    .filter((h) => h && h.id)
    .map((h) => ({
      id: String(h.id),
      name: String(h.name || "Habit"),
      emoji: String(h.emoji || "✨"),
      startDate: normalizeDateStr(h.startDate) || todayISO(),
      targetDays: Number(h.targetDays || 0),
      active: h.active !== false && String(h.active).toLowerCase() !== "false"
    }));

  const habitLogs = {};
  for (const [rawDate, map] of Object.entries(rawPartner.habitLogs || {})) {
    const d = normalizeDateStr(rawDate);
    if (!d || !map || typeof map !== "object") continue;
    habitLogs[d] = habitLogs[d] || {};
    for (const [hid, completed] of Object.entries(map)) {
      if (!hid) continue;
      habitLogs[d][String(hid)] = toBool(completed);
    }
  }

  return {
    name: String(rawPartner.name || PROFILES[1].name).trim() || PROFILES[1].name,
    userId: rawPartner.userId ? String(rawPartner.userId).trim() : "",
    moods,
    habits,
    habitLogs
  };
}

export function sanitizeStateDates() {
  state.selectedDate = normalizeDateStr(state.selectedDate) || todayISO();

  // Deduplicate & normalize moods (latest entry per date wins)
  const moodMap = new Map();
  for (const m of Array.isArray(state.moods) ? state.moods : []) {
    const d = normalizeDateStr(m && m.date);
    const score = Number(m && m.score);
    if (!d || isNaN(score) || score < 1 || score > 10) continue;
    moodMap.set(d, { ...m, date: d, score });
  }
  state.moods = Array.from(moodMap.values()).sort((a, b) => a.date.localeCompare(b.date));

  // Normalize habit startDates
  state.habits = (Array.isArray(state.habits) ? state.habits : []).map((h) => ({
    ...h,
    startDate: normalizeDateStr(h.startDate) || todayISO()
  }));

  // Normalize habitLogs keys and boolean values cleanly
  const cleanLogs = {};
  for (const [rawDate, map] of Object.entries(state.habitLogs || {})) {
    const d = normalizeDateStr(rawDate);
    if (!d || !map || typeof map !== "object") continue;
    cleanLogs[d] = cleanLogs[d] || {};
    for (const [hid, completed] of Object.entries(map)) {
      if (!hid) continue;
      cleanLogs[d][String(hid)] = toBool(completed);
    }
  }
  state.habitLogs = cleanLogs;

  // Normalize profile & partner (deduplicates & sorts partner moods, normalizes partner habits & habitLogs)
  const fallbackMeta = getProfileMeta(state.signedInProfileId || PROFILES[0].userId);
  if (!state.profile || typeof state.profile !== "object") {
    state.profile = { name: fallbackMeta.name, userId: fallbackMeta.userId };
  } else {
    const uid = String(state.profile.userId || fallbackMeta.userId).trim() || fallbackMeta.userId;
    const meta = getProfileMeta(uid);
    const rawName = String(state.profile.name || "").trim();
    const safeName = (!rawName || rawName.toLowerCase() === "you") ? meta.name : rawName;
    state.profile = {
      name: safeName,
      userId: uid
    };
  }
  state.partner = sanitizePartnerData(state.partner);
}

function resolveScriptUrl() {
  const stored = (localStorage.getItem(KEYS.scriptUrl) || "").trim();
  if (stored.startsWith("https://")) return stored;
  const fallback = (DEFAULT_SCRIPT_URL || "").trim();
  return fallback.startsWith("https://") ? fallback : "";
}

export const state = {
  activeTab: "today",
  selectedDate: todayISO(),
  chartRange: "7",
  usChartRange: "7",
  moodCalMonthOffset: 0,
  habitCalMonthOffset: 0,
  habitCalFilter: "all",
  lastSyncError: null,
  signedInProfileId: (localStorage.getItem(KEYS.signedInProfileId) || "").trim() || null,
  moods: readJSON(KEYS.moods, []),
  habits: readJSON(KEYS.habits, [
    { id: "h_workout", name: "Morning Workout", emoji: "🏃", startDate: todayISO(), targetDays: 30, active: true },
    { id: "h_water",   name: "Hydrate 3L",      emoji: "💧", startDate: todayISO(), targetDays: 21, active: true },
    { id: "h_read",    name: "Read 20 Mins",    emoji: "📚", startDate: todayISO(), targetDays: 0,  active: true }
  ]),
  habitLogs: readJSON(KEYS.habitLogs, {}),
  profile: readJSON(KEYS.profile, { name: PROFILES[0].name, userId: PROFILES[0].userId }),
  partner: readJSON(KEYS.partner, null),
  navOrder: readJSON(KEYS.navOrder, DEFAULT_NAV_ORDER),
  scriptUrl: resolveScriptUrl(),
  userToken: localStorage.getItem(KEYS.userToken) || ""
};

sanitizeStateDates();

export function persistState() {
  sanitizeStateDates();
  state.scriptUrl = (state.scriptUrl || "").trim();
  localStorage.setItem(KEYS.moods, JSON.stringify(state.moods));
  localStorage.setItem(KEYS.habits, JSON.stringify(state.habits));
  localStorage.setItem(KEYS.habitLogs, JSON.stringify(state.habitLogs));
  localStorage.setItem(KEYS.profile, JSON.stringify(state.profile));
  if (state.partner) {
    localStorage.setItem(KEYS.partner, JSON.stringify(state.partner));
  } else {
    localStorage.removeItem(KEYS.partner);
  }
  localStorage.setItem(KEYS.navOrder, JSON.stringify(state.navOrder));
  localStorage.setItem(KEYS.scriptUrl, state.scriptUrl);
  localStorage.setItem(KEYS.userToken, state.userToken);
  if (state.signedInProfileId) {
    localStorage.setItem(KEYS.signedInProfileId, state.signedInProfileId);
  } else {
    localStorage.removeItem(KEYS.signedInProfileId);
  }
}

export function getDisplayNames() {
  const byProfileUid = PROFILES.find(
    (p) => state.profile?.userId && p.userId.toLowerCase() === String(state.profile.userId).toLowerCase()
  );
  const bySignedIn = PROFILES.find(
    (p) => state.signedInProfileId && p.id.toLowerCase() === String(state.signedInProfileId).toLowerCase()
  );
  const meMatch = byProfileUid || bySignedIn || null;

  const me = meMatch
    ? { name: meMatch.name, emoji: meMatch.emoji, userId: meMatch.userId }
    : {
        name: (state.profile?.name && state.profile.name.toLowerCase() !== "you")
          ? state.profile.name
          : PROFILES[0].name,
        emoji: PROFILES[0].emoji,
        userId: state.profile?.userId || PROFILES[0].userId
      };

  const partnerMatch =
    PROFILES.find(
      (p) => state.partner?.userId && p.userId.toLowerCase() === String(state.partner.userId).toLowerCase()
    ) ||
    PROFILES.find((p) => p.userId.toLowerCase() !== me.userId.toLowerCase()) ||
    null;

  const partner = partnerMatch
    ? { name: partnerMatch.name, emoji: partnerMatch.emoji, userId: partnerMatch.userId }
    : {
        name: state.partner?.name || PROFILES[1].name,
        emoji: PROFILES[1].emoji,
        userId: state.partner?.userId || PROFILES[1].userId
      };

  return { me, partner };
}

export function clearSessionForSignOut() {
  state.signedInProfileId = null;
  state.userToken = "";
  state.profile = { name: PROFILES[0].name, userId: PROFILES[0].userId };
  state.partner = null;
  state.moods = [];
  state.habits = [];
  state.habitLogs = {};
  state.moodCalMonthOffset = 0;
  state.habitCalMonthOffset = 0;
  state.habitCalFilter = "all";
  state.lastSyncError = null;

  localStorage.removeItem(KEYS.signedInProfileId);
  localStorage.removeItem(KEYS.userToken);
  localStorage.removeItem(KEYS.profile);
  localStorage.removeItem(KEYS.partner);
  localStorage.removeItem(KEYS.moods);
  localStorage.removeItem(KEYS.habits);
  localStorage.removeItem(KEYS.habitLogs);
}

export function getPartnerActiveHabits() {
  if (!state.partner || !Array.isArray(state.partner.habits)) return [];
  return state.partner.habits.filter((h) => h.active !== false);
}

export function isPartnerHabitDone(date, habitId) {
  if (!state.partner || !state.partner.habitLogs) return false;
  const clean = normalizeDateStr(date);
  return Boolean(state.partner.habitLogs[clean] && state.partner.habitLogs[clean][habitId] === true);
}

export function getPartnerMoodForDate(date) {
  if (!state.partner || !Array.isArray(state.partner.moods)) return null;
  const clean = normalizeDateStr(date);
  return state.partner.moods.find((m) => normalizeDateStr(m.date) === clean) || null;
}

export function getPartnerHabitStreak(habitId, refDate = todayISO()) {
  if (!state.partner) return 0;
  let streak = 0;
  let cursor = normalizeDateStr(refDate) || todayISO();
  if (!isPartnerHabitDone(cursor, habitId)) {
    cursor = addDays(cursor, -1);
  }
  while (isPartnerHabitDone(cursor, habitId)) {
    streak++;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

export function getPartnerOverallHabitCompletion(days = 7, endDate = todayISO()) {
  const active = getPartnerActiveHabits();
  if (!active.length) return 0;
  let done = 0;
  const total = active.length * days;
  const base = normalizeDateStr(endDate) || todayISO();
  for (let i = 0; i < days; i++) {
    const d = addDays(base, -i);
    for (const h of active) {
      if (isPartnerHabitDone(d, h.id)) done++;
    }
  }
  return Math.round((done / total) * 100);
}

export function getActiveHabits() {
  return state.habits.filter((h) => h.active !== false);
}

export function isHabitDone(date, habitId) {
  const clean = normalizeDateStr(date);
  return Boolean(state.habitLogs[clean] && state.habitLogs[clean][habitId] === true);
}

export function getMoodForDate(date) {
  const clean = normalizeDateStr(date);
  return state.moods.find((m) => normalizeDateStr(m.date) === clean) || null;
}

export function getHabitStreak(habitId, refDate = todayISO()) {
  let streak = 0;
  let cursor = normalizeDateStr(refDate) || todayISO();
  if (!isHabitDone(cursor, habitId)) {
    cursor = addDays(cursor, -1);
  }
  while (isHabitDone(cursor, habitId)) {
    streak++;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

export function getHabitCompletionRate(habitId, days = 30) {
  let done = 0;
  const base = todayISO();
  for (let i = 0; i < days; i++) {
    if (isHabitDone(addDays(base, -i), habitId)) done++;
  }
  return Math.round((done / days) * 100);
}

export function getHabitDayProgress(habit, refDate) {
  if (!habit.targetDays || habit.targetDays <= 0) {
    return "Ongoing goal";
  }
  const start = new Date((normalizeDateStr(habit.startDate) || todayISO()) + "T12:00:00");
  const cur = new Date((normalizeDateStr(refDate) || todayISO()) + "T12:00:00");
  const diff = Math.floor((cur - start) / 86400000) + 1;
  const clamped = Math.max(1, diff);
  if (clamped > habit.targetDays) {
    return `Completed ${habit.targetDays}-day goal 🎉`;
  }
  return `Day ${clamped} of ${habit.targetDays} · ${habit.targetDays}-day goal`;
}

export function getOverallHabitCompletion(days = 7, endDate = todayISO()) {
  const active = getActiveHabits();
  if (!active.length) return 0;
  let done = 0;
  const total = active.length * days;
  const base = normalizeDateStr(endDate) || todayISO();
  for (let i = 0; i < days; i++) {
    const d = addDays(base, -i);
    for (const h of active) {
      if (isHabitDone(d, h.id)) done++;
    }
  }
  return Math.round((done / total) * 100);
}

export function getGlobalStreak() {
  const active = getActiveHabits();
  if (!active.length && !state.moods.length) return 0;
  let streak = 0;
  let cursor = todayISO();
  const hasActivity = (d) => {
    if (getMoodForDate(d)) return true;
    return active.some((h) => isHabitDone(d, h.id));
  };
  if (!hasActivity(cursor)) cursor = addDays(cursor, -1);
  while (hasActivity(cursor)) {
    streak++;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

export function getMoodStreaks(viewYear, viewMonth) {
  const today = todayISO();
  const todayObj = new Date(today + "T12:00:00");
  const targetYear = typeof viewYear === "number" ? viewYear : todayObj.getFullYear();
  const targetMonth = typeof viewMonth === "number" ? viewMonth : todayObj.getMonth();

  // Deduplicated normalized set of logged mood dates
  const loggedDates = new Set(
    state.moods.map((m) => normalizeDateStr(m && m.date)).filter(Boolean)
  );

  // Current consecutive mood streak
  let currentStreak = 0;
  let cursor = today;
  if (!loggedDates.has(cursor)) cursor = addDays(cursor, -1);
  while (loggedDates.has(cursor)) {
    currentStreak++;
    cursor = addDays(cursor, -1);
  }

  // Days logged in current Mon-Sun week
  const mondayOffset = (todayObj.getDay() + 6) % 7;
  const weekStart = addDays(today, -mondayOffset);
  const weekEnd = addDays(weekStart, 6);
  let weeklyCount = 0;
  for (const d of loggedDates) {
    if (d >= weekStart && d <= weekEnd) weeklyCount++;
  }

  // Days logged in viewed month
  const monthPrefix = `${targetYear}-${pad2(targetMonth + 1)}-`;
  let monthlyCount = 0;
  for (const d of loggedDates) {
    if (d.startsWith(monthPrefix)) monthlyCount++;
  }

  return { currentStreak, weeklyCount, monthlyCount };
}

export function getHabitPeriodStats(habitIdOrAll, year, month) {
  const today = todayISO();
  const todayObj = new Date(today + "T12:00:00");
  const targetYear = typeof year === "number" ? year : todayObj.getFullYear();
  const targetMonth = typeof month === "number" ? month : todayObj.getMonth();
  const active = getActiveHabits();
  const isAll = !habitIdOrAll || habitIdOrAll === "all";
  const targetHabits = isAll ? active : active.filter((h) => h.id === habitIdOrAll);

  if (!targetHabits.length) {
    return { currentStreak: 0, weeklyRate: 0, monthlyRate: 0 };
  }

  // Streak
  let currentStreak = 0;
  if (isAll) {
    let cursor = today;
    const anyDone = (d) => targetHabits.some((h) => isHabitDone(d, h.id));
    if (!anyDone(cursor)) cursor = addDays(cursor, -1);
    while (anyDone(cursor)) {
      currentStreak++;
      cursor = addDays(cursor, -1);
    }
  } else {
    currentStreak = getHabitStreak(habitIdOrAll);
  }

  // Current Mon-Sun week rate (elapsed days Mon..today, at least 1)
  const mondayOffset = (todayObj.getDay() + 6) % 7;
  const weekStart = addDays(today, -mondayOffset);
  const elapsedWeekDays = mondayOffset + 1;
  let weekDone = 0;
  for (let i = 0; i < elapsedWeekDays; i++) {
    const d = addDays(weekStart, i);
    for (const h of targetHabits) {
      if (isHabitDone(d, h.id)) weekDone++;
    }
  }
  const weeklyRate = Math.min(100, Math.round((weekDone / (targetHabits.length * elapsedWeekDays)) * 100));

  // Viewed month rate
  const daysInMonth = new Date(targetYear, targetMonth + 1, 0).getDate();
  const isCurrentMonth = targetYear === todayObj.getFullYear() && targetMonth === todayObj.getMonth();
  const isFutureMonth =
    targetYear > todayObj.getFullYear() ||
    (targetYear === todayObj.getFullYear() && targetMonth > todayObj.getMonth());

  const denomDays = isFutureMonth ? daysInMonth : (isCurrentMonth ? todayObj.getDate() : daysInMonth);
  let monthDone = 0;
  for (let day = 1; day <= daysInMonth; day++) {
    const iso = `${targetYear}-${String(targetMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    for (const h of targetHabits) {
      if (isHabitDone(iso, h.id)) monthDone++;
    }
  }
  const monthlyRate = denomDays > 0
    ? Math.min(100, Math.round((monthDone / (targetHabits.length * denomDays)) * 100))
    : 0;

  return { currentStreak, weeklyRate, monthlyRate };
}

export function getSynchronizedStreak(refDate = todayISO()) {
  if (!state.partner) return 0;
  const myActive = getActiveHabits();
  const partnerActive = getPartnerActiveHabits();

  const bothActiveOn = (d) => {
    const clean = normalizeDateStr(d);
    const meActive = Boolean(getMoodForDate(clean)) || myActive.some((h) => isHabitDone(clean, h.id));
    if (!meActive) return false;
    const partnerAct = Boolean(getPartnerMoodForDate(clean)) || partnerActive.some((h) => isPartnerHabitDone(clean, h.id));
    return partnerAct;
  };

  let streak = 0;
  let cursor = normalizeDateStr(refDate) || todayISO();
  if (!bothActiveOn(cursor)) cursor = addDays(cursor, -1);
  while (bothActiveOn(cursor)) {
    streak++;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

export function loadSampleData() {
  const base = todayISO();
  const scores = [6, 7, 5, 8, 8, 7, 9, 8];
  const notes = [
    "Slow start, caught up in afternoon",
    "Good walk and solid sleep",
    "A bit drained from late meetings",
    "Morning run, felt dialed in",
    "Productive deep work session",
    "Relaxed evening with family",
    "Great energy all day",
    "Morning workout, felt strong"
  ];
  const tagsList = [
    ["🧘 Calm"], ["😴 Rested"], ["🔋 Low Energy"], ["🏋️ Active", "⚡ Productive"],
    ["⚡ Productive"], ["🤝 Social", "🧘 Calm"], ["☀️ Sunny", "🏋️ Active"], ["🏋️ Active", "😴 Rested"]
  ];

  state.moods = scores.map((score, i) => ({
    date: addDays(base, -(scores.length - 1 - i)),
    score,
    tags: tagsList[i],
    note: notes[i]
  }));

  const active = getActiveHabits();
  for (let i = 0; i < 14; i++) {
    const d = addDays(base, -i);
    state.habitLogs[d] = state.habitLogs[d] || {};
    active.forEach((h, idx) => {
      state.habitLogs[d][h.id] = (i + idx) % 4 !== 2;
    });
  }
  persistState();
}

export function escapeHtml(str = "") {
  return String(str).replace(/[&<>"']/g, (m) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[m]));
}
