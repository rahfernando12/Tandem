import { DURATION_OPTIONS } from "../config.js";
import {
  state,
  todayISO,
  addDays,
  getActiveHabits,
  isHabitDone,
  getHabitStreak,
  getHabitCompletionRate,
  getHabitDayProgress,
  getOverallHabitCompletion,
  persistState,
  escapeHtml,
  formatAxisDate
} from "../state.js";
import { postAction } from "../api.js";

function renderHabitTrendSvg(habitId) {
  const base = todayISO();
  const daysCount = 21;
  // Rolling 7-day completion % for each of the last 21 days
  const ptsData = [];
  for (let i = daysCount - 1; i >= 0; i--) {
    const d = addDays(base, -i);
    let hits = 0;
    for (let j = 0; j < 7; j++) {
      if (isHabitDone(addDays(d, -j), habitId)) hits++;
    }
    ptsData.push({ date: d, pct: Math.round((hits / 7) * 100) });
  }

  const W = 400, H = 130;
  const padL = 30, padR = 12, padT = 14, padB = 22;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const xFor = (i) => padL + (i / (ptsData.length - 1)) * plotW;
  const yFor = (pct) => padT + plotH - (pct / 100) * plotH;

  const pts = ptsData.map((p, i) => ({ x: xFor(i), y: yFor(p.pct), ...p }));
  const line = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  const area = `${line} L ${pts[pts.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${pts[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;

  const grid = [0, 50, 100].map((v) => {
    const y = yFor(v);
    return `
      <line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#DCD7CC" stroke-dasharray="2 3" />
      <text x="${padL - 6}" y="${y + 3}" text-anchor="end" font-family="JetBrains Mono" font-size="9" fill="#666258">${v}%</text>
    `;
  }).join("");

  return `
    <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:130px;display:block;overflow:visible;" role="img" aria-label="Habit consistency trend">
      <defs>
        <linearGradient id="habGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#D94625" stop-opacity="0.22" />
          <stop offset="100%" stop-color="#D94625" stop-opacity="0.0" />
        </linearGradient>
      </defs>
      ${grid}
      <path d="${area}" fill="url(#habGrad)" />
      <path d="${line}" fill="none" stroke="#D94625" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
      <circle cx="${pts[pts.length - 1].x}" cy="${pts[pts.length - 1].y}" r="4" fill="#FCFBF7" stroke="#D94625" stroke-width="2" />
      <text x="${padL}" y="${H - 3}" font-family="JetBrains Mono" font-size="9" fill="#666258">${formatAxisDate(ptsData[0].date)}</text>
      <text x="${W - padR}" y="${H - 3}" text-anchor="end" font-family="JetBrains Mono" font-size="9" fill="#666258">${formatAxisDate(ptsData[ptsData.length - 1].date)}</text>
    </svg>
  `;
}

function buildSquareCalendarHtml(habitId, viewYear, viewMonth) {
  const today = todayISO();
  const firstDay = new Date(viewYear, viewMonth, 1);
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  // Monday-first offset (0=Mon .. 6=Sun)
  const startOffset = (firstDay.getDay() + 6) % 7;

  const dows = ["M", "T", "W", "T", "F", "S", "S"].map((d) => `<div class="cal-dow">${d}</div>`).join("");
  const blanks = Array.from({ length: startOffset }, () => `<div class="cal-sq empty"></div>`).join("");

  let cells = "";
  for (let day = 1; day <= daysInMonth; day++) {
    const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const done = isHabitDone(iso, habitId);
    const isToday = iso === today;
    const isFuture = iso > today;
    cells += `
      <button
        class="cal-sq ${done ? "done" : ""} ${isToday ? "today-sq" : ""} ${isFuture ? "future-sq" : ""}"
        data-cal-date="${iso}"
        type="button"
        aria-label="${iso} ${done ? "completed" : "not completed"}">
        ${day}
      </button>
    `;
  }

  return `<div class="cal-grid">${dows}${blanks}${cells}</div>`;
}

export function renderHabitsView(root, { rerender, openSheet, closeSheet }) {
  const date = state.selectedDate;
  const today = todayISO();
  const activeHabits = getActiveHabits();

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

    <section class="reveal reveal-3">
      <div class="section-head">
        <span class="kicker">Tap ✓ to Log · Tap Name for Calendar</span>
        <span class="kicker">${date > today ? "Future" : date === today ? "Today" : "Past"}</span>
      </div>

      <div class="habit-stack" id="habitStack">
        ${activeHabits.length ? activeHabits.map((h) => {
          const done = isHabitDone(date, h.id);
          const streak = getHabitStreak(h.id);
          const progressText = getHabitDayProgress(h, date);
          return `
            <div class="habit-row ${done ? "done" : ""}">
              <button class="habit-check-btn" data-toggle-hid="${h.id}" type="button" aria-label="Toggle ${escapeHtml(h.name)}" aria-pressed="${done}">
                <span class="habit-check">✓</span>
              </button>
              <button class="habit-body-btn" data-detail-hid="${h.id}" type="button">
                <span class="habit-info">
                  <span class="habit-name"><span>${h.emoji}</span> <span>${escapeHtml(h.name)}</span></span>
                  <span class="habit-meta">${progressText}</span>
                </span>
                <span class="habit-streak ${streak >= 3 ? "hot" : ""}">🔥 ${streak}d</span>
              </button>
            </div>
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

  // Habit Detail Popup (Square-Dot Calendar + Trend Line Chart + Quick Actions)
  const openHabitDetailPopup = (habitId, monthOffset = 0) => {
    const habit = state.habits.find((h) => h.id === habitId);
    if (!habit) return;

    const baseDate = new Date(todayISO() + "T12:00:00");
    baseDate.setDate(1);
    baseDate.setMonth(baseDate.getMonth() + monthOffset);
    const viewYear = baseDate.getFullYear();
    const viewMonth = baseDate.getMonth();
    const monthLabel = baseDate.toLocaleDateString("en-US", { month: "long", year: "numeric" });

    const streak = getHabitStreak(habitId);
    const rate30 = getHabitCompletionRate(habitId, 30);
    const doneOnSelected = isHabitDone(state.selectedDate, habitId);

    openSheet(`
      <div class="sheet-handle"></div>
      <div class="sheet-head">
        <h2>${habit.emoji} ${escapeHtml(habit.name)}</h2>
        <button class="close-btn" id="closeDetail" type="button" aria-label="Close">&times;</button>
      </div>
      <p class="helper-text">${getHabitDayProgress(habit, state.selectedDate)}</p>

      <div class="telemetry">
        <div class="metric">
          <span class="metric-label">Streak</span>
          <span class="metric-val">${streak}d</span>
          <span class="metric-sub">🔥 active</span>
        </div>
        <div class="metric">
          <span class="metric-label">30D Rate</span>
          <span class="metric-val">${rate30}%</span>
          <span class="metric-sub">consistency</span>
        </div>
        <div class="metric">
          <span class="metric-label">Selected</span>
          <span class="metric-val">${doneOnSelected ? "✓" : "—"}</span>
          <span class="metric-sub">${state.selectedDate.slice(5)}</span>
        </div>
      </div>

      <!-- Square-Dot Completion Calendar -->
      <div class="card">
        <div class="cal-header">
          <span class="kicker">${monthLabel}</span>
          <div class="move-btns">
            <button class="move-btn" id="calPrev" type="button" aria-label="Previous month">&lsaquo;</button>
            <button class="move-btn" id="calNext" type="button" aria-label="Next month">&rsaquo;</button>
          </div>
        </div>
        ${buildSquareCalendarHtml(habitId, viewYear, viewMonth)}
        <p class="helper-text" style="margin-top:8px;">Tap any square to toggle completion for that day.</p>
      </div>

      <!-- Rolling 7-Day Consistency Trend Chart -->
      <div class="card">
        <div class="section-head" style="margin-bottom:6px;">
          <span class="kicker">21-Day Consistency Trend</span>
          <span class="kicker">Rolling 7D %</span>
        </div>
        ${renderHabitTrendSvg(habitId)}
      </div>

      <div class="form-row">
        <button id="detailEditBtn" class="ghost-btn" style="flex:1;" type="button">✏️ Edit Habit</button>
        <button id="detailDoneBtn" class="cta-btn" style="flex:1;" type="button">Close</button>
      </div>
    `);

    const panel = document.getElementById("sheetPanel");
    panel.querySelector("#closeDetail").addEventListener("click", closeSheet);
    panel.querySelector("#detailDoneBtn").addEventListener("click", closeSheet);
    panel.querySelector("#calPrev").addEventListener("click", () => openHabitDetailPopup(habitId, monthOffset - 1));
    panel.querySelector("#calNext").addEventListener("click", () => openHabitDetailPopup(habitId, monthOffset + 1));
    panel.querySelector("#detailEditBtn").addEventListener("click", () => openManageDrawer());

    panel.querySelectorAll("[data-cal-date]").forEach((sq) => {
      sq.addEventListener("click", () => {
        const d = sq.dataset.calDate;
        state.habitLogs[d] = state.habitLogs[d] || {};
        const nextVal = !isHabitDone(d, habitId);
        state.habitLogs[d][habitId] = nextVal;
        persistState();
        rerender();
        openHabitDetailPopup(habitId, monthOffset);
        postAction("toggleHabit", { date: d, habitId, completed: nextVal });
      });
    });
  };

  // Manage & Edit Habits Drawer (supports ANY emoji + editing existing habits)
  const openManageDrawer = () => {
    const active = getActiveHabits();
    openSheet(`
      <div class="sheet-handle"></div>
      <div class="sheet-head">
        <h2>Manage &amp; Edit Habits</h2>
        <button class="close-btn" id="closeManage" type="button" aria-label="Close">&times;</button>
      </div>
      <p class="helper-text">Type or paste <strong>any emoji</strong> from your keyboard. Edit existing habits below and tap Save.</p>

      <div class="form-grid">
        <input id="newHabitEmoji" class="emoji-input" type="text" maxlength="4" value="✨" aria-label="New habit emoji">
        <input id="newHabitName" class="text-input" type="text" maxlength="40" placeholder="New habit name...">
      </div>

      <div class="form-row">
        <select id="newHabitDuration" class="select-input" aria-label="Tracking duration">
          ${DURATION_OPTIONS.map((opt) => `<option value="${opt.value}" ${opt.value === 30 ? "selected" : ""}>${opt.label}</option>`).join("")}
        </select>
        <button id="addHabitSubmit" class="cta-btn accent" type="button">+ Add</button>
      </div>

      <div class="section-head" style="margin: 6px 0 0;">
        <span class="kicker">Edit Active Habits (${active.length})</span>
      </div>

      <div class="reorder-list" id="manageHabitList">
        ${active.map((h) => `
          <div class="edit-habit-card" data-edit-card="${h.id}">
            <div class="form-grid">
              <input class="emoji-input edit-emoji" type="text" maxlength="4" value="${escapeHtml(h.emoji || "✨")}" aria-label="Edit emoji">
              <input class="text-input edit-name" type="text" maxlength="40" value="${escapeHtml(h.name)}" aria-label="Edit habit name">
            </div>
            <div class="form-row">
              <select class="select-input edit-dur" style="height:38px;font-size:13px;">
                ${DURATION_OPTIONS.map((opt) => `<option value="${opt.value}" ${Number(h.targetDays || 0) === opt.value ? "selected" : ""}>${opt.label}</option>`).join("")}
              </select>
              <button class="cta-btn save-edit-btn" data-hid="${h.id}" type="button" style="height:38px;padding:0 12px;">Save</button>
              <button class="ghost-btn archive-btn" data-hid="${h.id}" type="button" style="height:38px;padding:0 10px;">Archive</button>
            </div>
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
      const emoji = panel.querySelector("#newHabitEmoji").value.trim() || "✨";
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

    panel.querySelectorAll(".save-edit-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const hid = btn.dataset.hid;
        const card = panel.querySelector(`[data-edit-card="${hid}"]`);
        const h = state.habits.find((x) => x.id === hid);
        if (!h || !card) return;
        const newName = card.querySelector(".edit-name").value.trim();
        const newEmoji = card.querySelector(".edit-emoji").value.trim() || "✨";
        const newDur = Number(card.querySelector(".edit-dur").value);
        if (!newName) return;
        h.name = newName;
        h.emoji = newEmoji;
        h.targetDays = newDur;
        persistState();
        postAction("saveHabitDef", h);
        btn.textContent = "Saved ✓";
        setTimeout(() => { btn.textContent = "Save"; }, 1200);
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

  // Event bindings
  root.querySelectorAll(".day-cell").forEach((cell) => {
    cell.addEventListener("click", () => {
      state.selectedDate = cell.dataset.date;
      rerender();
    });
  });

  root.querySelectorAll("[data-toggle-hid]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const hid = btn.dataset.toggleHid;
      state.habitLogs[date] = state.habitLogs[date] || {};
      const nextVal = !isHabitDone(date, hid);
      state.habitLogs[date][hid] = nextVal;
      persistState();
      rerender();
      postAction("toggleHabit", { date, habitId: hid, completed: nextVal });
    });
  });

  root.querySelectorAll("[data-detail-hid]").forEach((btn) => {
    btn.addEventListener("click", () => openHabitDetailPopup(btn.dataset.detailHid, 0));
  });

  root.querySelector("#manageHabitsBtn").addEventListener("click", openManageDrawer);
  root.querySelector("#emptyAddHabit")?.addEventListener("click", openManageDrawer);
}
