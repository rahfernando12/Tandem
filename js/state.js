import { DEFAULT_NAV_ORDER, DEFAULT_SCRIPT_URL } from "./config.js";

const KEYS = {
  moods: "tandem_moods_v1",
  habits: "tandem_habit_defs_v1",
  habitLogs: "tandem_habit_logs_v1",
  profile: "tandem_profile_v1",
  partner: "tandem_partner_v1",
  navOrder: "tandem_nav_order_v1",
  scriptUrl: "tandem_script_url_v1",
  userToken: "tandem_user_token_v1"
};

/**
 * Bulletproof date normalizer: converts JS Date strings (e.g. "Tue Dec 01 2026 00:00:00 GMT+0300..."),
 * ISO timestamps, or YYYY-MM-DD into a clean local "YYYY-MM-DD" string.
 */
export function normalizeDateStr(val) {
  if (!val) return "";
  const s = String(val).trim();
  const isoMatch = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) return isoMatch[1];

  const parsed = new Date(s);
  if (!isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, "0");
    const d = String(parsed.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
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
    habitLogs[d] = { ...(habitLogs[d] || {}), ...map };
  }

  return {
    name: String(rawPartner.name || "Partner").trim() || "Partner",
    moods,
    habits,
    habitLogs
  };
}

export function sanitizeStateDates() {
  // Deduplicate & normalize moods
  const moodMap = new Map();
  for (const m of state.moods) {
    const d = normalizeDateStr(m.date);
    if (!d) continue;
    moodMap.set(d, { ...m, date: d, score: Number(m.score) });
  }
  state.moods = Array.from(moodMap.values()).sort((a, b) => a.date.localeCompare(b.date));

  // Normalize habit startDates
  state.habits = state.habits.map((h) => ({
    ...h,
    startDate: normalizeDateStr(h.startDate) || todayISO()
  }));

  // Normalize habitLogs keys
  const cleanLogs = {};
  for (const [rawDate, map] of Object.entries(state.habitLogs || {})) {
    const d = normalizeDateStr(rawDate);
    if (!d) continue;
    cleanLogs[d] = { ...(cleanLogs[d] || {}), ...map };
  }
  state.habitLogs = cleanLogs;

  // Normalize profile & partner
  if (!state.profile || typeof state.profile !== "object") {
    state.profile = { name: "You", userId: state.userToken || "primary" };
  } else {
    state.profile = {
      name: String(state.profile.name || "You").trim() || "You",
      userId: String(state.profile.userId || state.userToken || "primary").trim() || "primary"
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
  moods: readJSON(KEYS.moods, []),
  habits: readJSON(KEYS.habits, [
    { id: "h_workout", name: "Morning Workout", emoji: "🏃", startDate: todayISO(), targetDays: 30, active: true },
    { id: "h_water",   name: "Hydrate 3L",      emoji: "💧", startDate: todayISO(), targetDays: 21, active: true },
    { id: "h_read",    name: "Read 20 Mins",    emoji: "📚", startDate: todayISO(), targetDays: 0,  active: true }
  ]),
  habitLogs: readJSON(KEYS.habitLogs, {}),
  profile: readJSON(KEYS.profile, { name: "You", userId: "primary" }),
  partner: readJSON(KEYS.partner, null),
  navOrder: readJSON(KEYS.navOrder, DEFAULT_NAV_ORDER),
  scriptUrl: resolveScriptUrl(),
  userToken: localStorage.getItem(KEYS.userToken) || "primary"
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
}

export function getPartnerActiveHabits() {
  if (!state.partner || !Array.isArray(state.partner.habits)) return [];
  return state.partner.habits.filter((h) => h.active !== false);
}

export function isPartnerHabitDone(date, habitId) {
  if (!state.partner || !state.partner.habitLogs) return false;
  const clean = normalizeDateStr(date);
  return Boolean(state.partner.habitLogs[clean] && state.partner.habitLogs[clean][habitId]);
}

export function getPartnerMoodForDate(date) {
  if (!state.partner || !Array.isArray(state.partner.moods)) return null;
  const clean = normalizeDateStr(date);
  return state.partner.moods.find((m) => m.date === clean) || null;
}

export function getPartnerHabitStreak(habitId) {
  if (!state.partner) return 0;
  let streak = 0;
  let cursor = todayISO();
  if (!isPartnerHabitDone(cursor, habitId)) {
    cursor = addDays(cursor, -1);
  }
  while (isPartnerHabitDone(cursor, habitId)) {
    streak++;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

export function getPartnerOverallHabitCompletion(days = 7) {
  const active = getPartnerActiveHabits();
  if (!active.length) return 0;
  let done = 0;
  const total = active.length * days;
  const base = todayISO();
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
  return Boolean(state.habitLogs[clean] && state.habitLogs[clean][habitId]);
}

export function getMoodForDate(date) {
  const clean = normalizeDateStr(date);
  return state.moods.find((m) => m.date === clean) || null;
}

export function getHabitStreak(habitId) {
  let streak = 0;
  let cursor = todayISO();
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

export function getOverallHabitCompletion(days = 7) {
  const active = getActiveHabits();
  if (!active.length) return 0;
  let done = 0;
  const total = active.length * days;
  const base = todayISO();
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
