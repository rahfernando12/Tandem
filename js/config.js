// Optional: Paste your deployed Google Apps Script /exec URL here,
// or leave blank and enter it inside Menu -> Google Sheets Sync on your phone.
export const DEFAULT_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbxFIFvNl9lDiBNi03Jf4MuESE6ZgY-sieKVSEkYW-ZEm5WFFC2X1CHS0oP8S2x17JbUJw/exec";

// Swap "Dog" and "Cat" (and emojis) with your real names here.
// `userId` must match the keys in Apps Script Script Properties (`USER_TOKENS` / `USER_PROFILES`).
export const PROFILES = [
  { id: "dog", userId: "primary", name: "Dog", emoji: "🐶", color: "var(--accent)" },
  { id: "cat", userId: "wife",    name: "Cat", emoji: "🐱", color: "var(--partner-accent)" }
];

export function getProfileMeta(userIdOrId) {
  const key = String(userIdOrId || "").trim().toLowerCase();
  const found = PROFILES.find(
    (p) => p.id.toLowerCase() === key || p.userId.toLowerCase() === key
  );
  if (found) return found;
  return {
    id: key || PROFILES[0].id,
    userId: key || PROFILES[0].userId,
    name: userIdOrId ? String(userIdOrId) : PROFILES[0].name,
    emoji: "✨",
    color: "var(--accent)"
  };
}

export const EMOTIONS = [
  { score: 10, emoji: "🏆", label: "On Top of the World", short: "Peak" },
  { score: 9,  emoji: "🤩", label: "Joyful & Inspired",   short: "Inspired" },
  { score: 8,  emoji: "✨", label: "Energized & Flowing", short: "Flowing" },
  { score: 7,  emoji: "😊", label: "Peaceful & Content",  short: "Content" },
  { score: 6,  emoji: "🙂", label: "Steady & Balanced",   short: "Steady" },
  { score: 5,  emoji: "😐", label: "Neutral & Fine",      short: "Neutral" },
  { score: 4,  emoji: "😕", label: "Anxious & Unsettled", short: "Unsettled" },
  { score: 3,  emoji: "😩", label: "Exhausted & Drained", short: "Drained" },
  { score: 2,  emoji: "😔", label: "Sad & Heavy",         short: "Heavy" },
  { score: 1,  emoji: "🌧️", label: "Devastated & Rough",  short: "Rough" }
];

export const FEELING_TAGS = [
  "😴 Rested",
  "⚡ Productive",
  "☀️ Sunny",
  "🧘 Calm",
  "🏋️ Active",
  "🤝 Social",
  "😮‍💨 Stressed",
  "🔋 Low Energy"
];

export const DURATION_OPTIONS = [
  { value: 0,  label: "Ongoing" },
  { value: 7,  label: "7-Day Sprint" },
  { value: 14, label: "14-Day Goal" },
  { value: 21, label: "21-Day Goal" },
  { value: 30, label: "30-Day Goal" },
  { value: 60, label: "60-Day Goal" },
  { value: 90, label: "90-Day Goal" }
];

export const HABIT_EMOJIS = ["🏃", "💧", "📚", "🥗", "🧘", "🏋️", "😴", "✍️", "☀️", "📵", "💊", "🚶"];

export const NAV_MODULES = {
  today:  { id: "today",  label: "Today",  tag: "Daily Summary", icon: "sun" },
  habits: { id: "habits", label: "Habits", tag: "Habit Ledger",  icon: "check" },
  mood:   { id: "mood",   label: "Mood",   tag: "Mood Ledger",   icon: "heart" },
  gym:    { id: "gym",    label: "Gym",    tag: "Phase 3",       icon: "dumbbell" },
  us:     { id: "us",     label: "Us",     tag: "Us Ledger",     icon: "users" },
  coach:  { id: "coach",  label: "Coach",  tag: "Phase 4",       icon: "spark" }
};

export const DEFAULT_NAV_ORDER = ["today", "habits", "mood", "gym", "us", "coach"];

export function getEmotionByScore(score) {
  return EMOTIONS.find((e) => e.score === Number(score)) || null;
}
