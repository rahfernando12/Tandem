import { DEFAULT_NAV_ORDER, DEFAULT_SCRIPT_URL } from "./config.js";

const KEYS = {
  moods: "tandem_moods_v1",
  habits: "tandem_habit_defs_v1",
  habitLogs: "tandem_habit_logs_v1",
  navOrder: "tandem_nav_order_v1",
  scriptUrl: "tandem_script_url_v1",
  userToken: "tandem_user_token_v1"
};

export function todayISO() {
  const d = new Date();
  const offset = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offset).toISOString().slice(0, 10);
}

export function addDays(isoDate, delta) {
  const d = new Date(isoDate + "T12:00:00");
  d.setDate(d.getDate() + delta);
  return d.toISOString().slice(0, 10);
}

export function formatShortDate(isoDate) {
  const today = todayISO();
  if (isoDate === today) return "Today";
  if (isoDate === addDays(today, -1)) return "Yesterday";
  if (isoDate === addDays(today, 1)) return "Tomorrow";
  const d = new Date(isoDate + "T12:00:00");
  return d.toLocaleDateString("en-US", { weekday: "short", day: "numeric", month: "short" });
}

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export const state = {
  activeTab: "today",
  selectedDate: todayISO(),
  chartRange: "7",
  moods: readJSON(KEYS.moods, []),
  habits: readJSON(KEYS.habits, [
    { id: "h_workout", name: "Morning Workout", emoji: "🏃", startDate: todayISO(), targetDays: 30, active: true },
    { id: "h_water",   name: "Hydrate 3L",      emoji: "💧", startDate: todayISO(), targetDays: 21, active: true },
    { id: "h_read",    name: "Read 20 Mins",    emoji: "📚", startDate: todayISO(), targetDays: 0,  active: true }
  ]),
  habitLogs: readJSON(KEYS.habitLogs, {}), // { "2026-12-19": { "h_workout": true } }
  navOrder: readJSON(KEYS.navOrder, DEFAULT_NAV_ORDER),
  scriptUrl: localStorage.getItem(KEYS.scriptUrl) || DEFAULT_SCRIPT_URL,
  userToken: localStorage.getItem(KEYS.userToken) || "primary"
};

export function persistState() {
  state.moods.sort((a, b) => a.date.localeCompare(b.date));
  localStorage.setItem(KEYS.moods, JSON.stringify(state.moods));
  localStorage.setItem(KEYS.habits, JSON.stringify(state.habits));
  localStorage.setItem(KEYS.habitLogs, JSON.stringify(state.habitLogs));
  localStorage.setItem(KEYS.navOrder, JSON.stringify(state.navOrder));
  localStorage.setItem(KEYS.scriptUrl, state.scriptUrl);
  localStorage.setItem(KEYS.userToken, state.userToken);
}

export function getActiveHabits() {
  return state.habits.filter((h) => h.active !== false);
}

export function isHabitDone(date, habitId) {
  return Boolean(state.habitLogs[date] && state.habitLogs[date][habitId]);
}

export function getMoodForDate(date) {
  return state.moods.find((m) => m.date === date) || null;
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

export function getHabitDayProgress(habit, refDate) {
  if (!habit.targetDays || habit.targetDays <= 0) {
    return "Ongoing goal";
  }
  const start = new Date((habit.startDate || todayISO()) + "T12:00:00");
  const cur = new Date(refDate + "T12:00:00");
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
  for (let i = 0; i < 8; i++) {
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
