import { DURATION_OPTIONS, HABIT_EMOJIS } from "../config.js";
import {
  state,
  todayISO,
  addDays,
  getActiveHabits,
  isHabitDone,
  getHabitStreak,
  getHabitDayProgress,
  getOverallHabitCompletion,
  persistState,
  escapeHtml
} from "../state.js";
import { postAction } from "../api.js";

export function renderHabitsView(root, { rerender, openSheet, closeSheet }) {
  const date = state.selectedDate;
  const today = todayISO();
  const activeHabits = getActiveHabits();

  // 7-day strip centered to show 2 past days, today/selected, and 4 future days
  const stripStart = addDays(date, -2);
  const days = Array.from({ length: 7 }, (_, i) => {
    const iso = addDays(stripStart, i);
    const dObj = new Date(iso + "T12:00:00");
    return {
      iso,
      dow: dObj.toLocaleDateString("en-US", { weekday: "short" }).slice(0, 2),
      dom: dObj.getDate(),
      isFuture: iso > today,
      isToday: iso === today
    };
  });

  const bestStreak = activeHabits.length
    ? Math.max(...activeHabits.map((h) => getHabitStreak(h.id)))
    : 0;
  const doneToday = activeHabits.filter((h) => isHabitDone(date, h.id)).length;

  root.innerHTML = `
    <section class="reveal">
      <div class="section-head">
        <div>
          <span class="kicker">Habit Zone</span>
          <h2 class="page-title">${date > today ? "Plan Ahead" : "Daily Habits"}</h2>
        </div>
        <button id="manageHabitsBtn" class="ghost-btn" type="button">⚙️ Manage</button>
      </div>

      <!-- 7-Day Current & Future Date Strip -->
      <div class="day-strip" role="tablist" aria-label="Select habit date">
        ${days.map((d) => `
          <button
            class="day-cell ${d.iso === date ? "selected" : ""} ${d.isFuture ? "future" : ""} ${d.isToday ? "today-mark" : ""}"
            data-date="${d.iso}"
            type="button">
            <span class="dow">${d.dow}</span>
            <span class="dom">${d.dom}</span>
          </button>
        `).join("")}
      </div>
    </section>

    <!-- Habit Stats Strip -->
    <section class="reveal reveal-2">
      <div class="telemetry">
        <div class="metric">
          <span class="metric-label">Done</span>
          <span class="metric-val">${doneToday}/${activeHabits.length}</span>
          <span class="metric-sub">${date > today ? "scheduled" : "selected day"}</span>
        </div>
        <div class="metric">
          <span class="metric-label">Best Streak</span>
          <span class="metric-val">${bestStreak}d</span>
          <span class="metric-sub">🔥 current</span>
        </div>
        <div class="metric">
          <span class="metric-label">30D Rate</span>
          <span class="metric-val">${getOverallHabitCompletion(30)}%</span>
          <span class="metric-sub">consistency</span>
        </div>
      </div>
    </section>

    <!-- Big Tactile Habit Check-Off Buttons -->
    <section class="reveal reveal-3">
      <div class="section-head">
        <span class="kicker">Tap to Tick Off</span>
        <span class="kicker">${date > today ? "Future Date" : date === today ? "Today" : "Past Date"}</span>
      </div>

      <div class="habit-stack" id="habitStack">
        ${activeHabits.length ? activeHabits.map((h) => {
          const done = isHabitDone(date, h.id);
          const streak = getHabitStreak(h.id);
          const progressText = getHabitDayProgress(h, date);
          return `
            <button class="habit-btn ${done ? "done" : ""}" data-hid="${h.id}" type="button" aria-pressed="${done}">
              <span class="habit-check" aria-hidden="true">✓</span>
              <span class="habit-info">
                <span class="habit-name"><span>${h.emoji}</span> <span>${escapeHtml(h.name)}</span></span>
                <span class="habit-meta">${progressText}</span>
              </span>
              <span class="habit-streak ${streak >= 3 ? "hot" : ""}">🔥 ${streak}d</span>
            </button>
          `;
        }).join("") : `
          <div class="card empty-box">
            <p style="margin:0 0 12px;">No active habits yet. Add your first habit and target duration.</p>
            <button id="emptyAddHabit" class="cta-btn accent" type="button">+ Create Habit</button>
          </div>
        `}
      </div>
    </section>
  `;

  // Date strip click
  root.querySelectorAll(".day-cell").forEach((cell) => {
    cell.addEventListener("click", () => {
      state.selectedDate = cell.dataset.date;
      rerender();
    });
  });

  // Big habit button click
  root.querySelectorAll(".habit-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const hid = btn.dataset.hid;
      state.habitLogs[date] = state.habitLogs[date] || {};
      const nextVal = !isHabitDone(date, hid);
      state.habitLogs[date][hid] = nextVal;
      persistState();
      rerender();
      postAction("toggleHabit", { date, habitId: hid, completed: nextVal });
    });
  });

  const openManageDrawer = () => {
    const active = getActiveHabits();
    openSheet(`
      <div class="sheet-handle"></div>
      <div class="sheet-head">
        <h2>Manage Habits</h2>
        <button class="close-btn" id="closeManage" type="button" aria-label="Close">&times;</button>
      </div>
      <p class="helper-text">Add new habits and set how many days you want to track them. Archiving hides a habit without deleting its past streak history.</p>

      <div class="form-grid">
        <select id="newHabitEmoji" class="select-input" aria-label="Habit icon">
          ${HABIT_EMOJIS.map((em) => `<option value="${em}">${em}</option>`).join("")}
        </select>
        <input id="newHabitName" class="text-input" type="text" maxlength="40" placeholder="e.g., Walk 8,000 steps">
      </div>

      <div class="form-row">
        <select id="newHabitDuration" class="select-input" aria-label="Tracking duration">
          ${DURATION_OPTIONS.map((opt) => `<option value="${opt.value}" ${opt.value === 30 ? "selected" : ""}>${opt.label}</option>`).join("")}
        </select>
        <button id="addHabitSubmit" class="cta-btn accent" type="button">+ Add</button>
      </div>

      <div class="section-head" style="margin: 6px 0 0;">
        <span class="kicker">Active Habits (${active.length})</span>
      </div>

      <div class="reorder-list" id="manageHabitList">
        ${active.map((h) => `
          <div class="reorder-row">
            <div style="flex:1;min-width:0;">
              <div style="font-weight:600;">${h.emoji} ${escapeHtml(h.name)}</div>
              <div class="helper-text">Started ${h.startDate || today}</div>
            </div>
            <select class="select-input dur-select" data-hid="${h.id}" style="width:118px;height:34px;font-size:12px;">
              ${DURATION_OPTIONS.map((opt) => `<option value="${opt.value}" ${Number(h.targetDays || 0) === opt.value ? "selected" : ""}>${opt.label}</option>`).join("")}
            </select>
            <button class="ghost-btn archive-btn" data-hid="${h.id}" type="button" style="height:34px;padding:0 10px;">Archive</button>
          </div>
        `).join("")}
      </div>

      <button id="doneManage" class="cta-btn full-width" type="button">Done</button>
    `);

    const panel = document.getElementById("sheetPanel");
    panel.querySelector("#closeManage").addEventListener("click", closeSheet);
    panel.querySelector("#doneManage").addEventListener("click", closeSheet);

    panel.querySelector("#addHabitSubmit").addEventListener("click", () => {
      const name = panel.querySelector("#newHabitName").value.trim();
      if (!name) return;
      const emoji = panel.querySelector("#newHabitEmoji").value;
      const targetDays = Number(panel.querySelector("#newHabitDuration").value);
      const newHabit = {
        id: "h_" + Date.now().toString(36),
        name,
        emoji,
        startDate: todayISO(),
        targetDays,
        active: true
      };
      state.habits.push(newHabit);
      persistState();
      postAction("saveHabitDef", newHabit);
      rerender();
      openManageDrawer();
    });

    panel.querySelectorAll(".dur-select").forEach((sel) => {
      sel.addEventListener("change", () => {
        const h = state.habits.find((x) => x.id === sel.dataset.hid);
        if (!h) return;
        h.targetDays = Number(sel.value);
        persistState();
        postAction("saveHabitDef", h);
        rerender();
      });
    });

    panel.querySelectorAll(".archive-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const h = state.habits.find((x) => x.id === btn.dataset.hid);
        if (!h) return;
        h.active = false;
        persistState();
        postAction("archiveHabitDef", { id: h.id });
        rerender();
        openManageDrawer();
      });
    });
  };

  root.querySelector("#manageHabitsBtn").addEventListener("click", openManageDrawer);
  root.querySelector("#emptyAddHabit")?.addEventListener("click", openManageDrawer);
}
