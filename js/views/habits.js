import { DURATION_OPTIONS } from "../config.js";
import {
  state,
  todayISO,
  addDays,
  normalizeDateStr,
  formatTooltipDate,
  getActiveHabits,
  isHabitDone,
  getHabitStreak,
  getHabitCompletionRate,
  getHabitDayProgress,
  getOverallHabitCompletion,
  getHabitPeriodStats,
  persistState,
  escapeHtml,
  formatAxisDate
} from "../state.js";
import { postAction } from "../api.js";
import { positionElementTooltip } from "./today.js";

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
  const selected = normalizeDateStr(state.selectedDate) || today;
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
    const isSelected = iso === selected;
    const isFuture = iso > today;
    cells += `
      <button
        class="cal-sq ${done ? "done" : ""} ${isToday ? "today-sq" : ""} ${isSelected ? "selected-sq" : ""} ${isFuture ? "future-sq" : ""}"
        data-cal-date="${iso}"
        type="button"
        aria-label="${iso} ${done ? "completed" : "not completed"}">
        ${day}
      </button>
    `;
  }

  return `<div class="cal-grid">${dows}${blanks}${cells}</div>`;
}

function getAllHabitsSquareStyle(pct) {
  if (pct <= 0) return "";
  if (pct <= 33) return 'style="background:#E2EFE2;border-color:#C3DEC5;color:#1F4E35;font-weight:600;"';
  if (pct <= 66) return 'style="background:#A9D4AF;border-color:#8BC293;color:#163C28;font-weight:700;"';
  if (pct < 100) return 'style="background:#5FA374;border-color:#4D8F62;color:#FCFBF7;font-weight:700;"';
  return 'style="background:#246E49;border-color:#1D5A3B;color:#FCFBF7;font-weight:700;"';
}

function buildAllHabitsDayInfo(iso, activeHabits) {
  const dateLabel = formatTooltipDate(iso);
  const completed = activeHabits.filter((h) => isHabitDone(iso, h.id));
  const total = activeHabits.length;
  const pct = total ? Math.round((completed.length / total) * 100) : 0;
  const summary = `${completed.length}/${total} done · ${pct}%`;

  const completedList = completed.length
    ? completed.map((h) => `${h.emoji || "✨"} ${h.name}`).join(" · ")
    : "No habits completed";
  const shortList = completedList.length > 52 ? completedList.slice(0, 52).trimEnd() + "…" : completedList;

  return {
    tooltipHtml: `
      <div class="chart-tooltip-row">
        <span class="chart-tooltip-date">${escapeHtml(dateLabel)}</span>
        <span class="chart-tooltip-score">${escapeHtml(summary)}</span>
      </div>
      <div class="chart-tooltip-note">${escapeHtml(shortList)}</div>
    `,
    inspectHtml: `
      <span class="cal-inspect-main"><strong>${escapeHtml(dateLabel)}</strong> &middot; ${escapeHtml(completed.length ? shortList : "No habits completed")}</span>
      <strong style="flex-shrink:0;color:var(--ok);">${completed.length}/${total} (${pct}%)</strong>
    `
  };
}

function buildSingleHabitDayInfo(iso, habit) {
  const dateLabel = formatTooltipDate(iso);
  const today = todayISO();
  const done = isHabitDone(iso, habit.id);
  const isFuture = iso > today;
  const statusText = done ? "✓ Completed" : (isFuture ? "Scheduled" : "○ Not completed");
  const label = `${habit.emoji || "✨"} ${habit.name}`;

  return {
    tooltipHtml: `
      <div class="chart-tooltip-row">
        <span class="chart-tooltip-date">${escapeHtml(dateLabel)}</span>
        <span class="chart-tooltip-score">${escapeHtml(statusText)}</span>
      </div>
      <div class="chart-tooltip-note">${escapeHtml(label)}</div>
    `,
    inspectHtml: `
      <span class="cal-inspect-main"><strong>${escapeHtml(dateLabel)}</strong> &middot; ${escapeHtml(label)}</span>
      <strong style="flex-shrink:0;color:${done ? "var(--ok)" : "var(--text-muted)"};">${escapeHtml(statusText)}</strong>
    `
  };
}

function renderInlineHabitsCalendar(container, rerender) {
  const activeHabits = getActiveHabits();
  if (
    state.habitCalFilter &&
    state.habitCalFilter !== "all" &&
    !activeHabits.some((h) => h.id === state.habitCalFilter)
  ) {
    state.habitCalFilter = "all";
  }

  const filter = state.habitCalFilter || "all";
  const isAll = filter === "all";
  const singleHabit = isAll ? null : activeHabits.find((h) => h.id === filter);
  const today = todayISO();
  const selected = normalizeDateStr(state.selectedDate) || today;

  const baseDate = new Date(selected + "T12:00:00");
  baseDate.setDate(1);
  baseDate.setMonth(baseDate.getMonth() + (state.habitCalMonthOffset || 0));
  const viewYear = baseDate.getFullYear();
  const viewMonth = baseDate.getMonth();
  const monthLabel = baseDate.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const startOffset = (new Date(viewYear, viewMonth, 1).getDay() + 6) % 7;

  const stats = getHabitPeriodStats(filter, viewYear, viewMonth);

  const pillsHtml = `
    <div class="cal-filter-row" role="tablist" aria-label="Filter habits calendar">
      <button class="cal-filter-pill ${isAll ? "active" : ""}" data-cal-filter="all" type="button">All Habits (%)</button>
      ${activeHabits.map((h) => `
        <button class="cal-filter-pill ${filter === h.id ? "active" : ""}" data-cal-filter="${h.id}" type="button">
          <span>${escapeHtml(h.emoji || "✨")}</span>
          <span>${escapeHtml(h.name)}</span>
        </button>
      `).join("")}
    </div>
  `;

  const dows = ["M", "T", "W", "T", "F", "S", "S"].map((d) => `<div class="cal-dow">${d}</div>`).join("");
  const blanks = Array.from({ length: startOffset }, () => `<div class="cal-sq empty"></div>`).join("");

  let cells = "";
  for (let day = 1; day <= daysInMonth; day++) {
    const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const isToday = iso === today;
    const isSelected = iso === selected;
    const isFuture = iso > today;

    if (isAll) {
      const doneCount = activeHabits.filter((h) => isHabitDone(iso, h.id)).length;
      const pct = activeHabits.length ? Math.round((doneCount / activeHabits.length) * 100) : 0;
      const styleAttr = getAllHabitsSquareStyle(pct);
      cells += `
        <button
          class="cal-sq ${pct > 0 ? "pct-logged" : ""} ${isToday ? "today-sq" : ""} ${isSelected ? "selected-sq" : ""} ${isFuture && pct === 0 ? "future-sq" : ""}"
          data-inline-cal-date="${iso}"
          type="button"
          ${styleAttr}
          aria-label="${iso}, ${pct}% habits completed (${doneCount} of ${activeHabits.length})">
          ${day}
        </button>
      `;
    } else {
      const done = isHabitDone(iso, filter);
      cells += `
        <button
          class="cal-sq ${done ? "done" : ""} ${isToday ? "today-sq" : ""} ${isSelected ? "selected-sq" : ""} ${isFuture ? "future-sq" : ""}"
          data-inline-cal-date="${iso}"
          type="button"
          aria-label="${iso}, ${done ? "completed" : "not completed"}">
          ${day}
        </button>
      `;
    }
  }

  const footerHtml = isAll
    ? `
      <div class="cal-legend">
        <span>0%</span>
        <span class="cal-legend-swatches" aria-hidden="true">
          <span class="cal-legend-dot" style="background:var(--bg);border:1px solid var(--border);"></span>
          <span class="cal-legend-dot" style="background:#E2EFE2;border:1px solid #C3DEC5;"></span>
          <span class="cal-legend-dot" style="background:#A9D4AF;border:1px solid #8BC293;"></span>
          <span class="cal-legend-dot" style="background:#5FA374;border:1px solid #4D8F62;"></span>
          <span class="cal-legend-dot" style="background:#246E49;border:1px solid #1D5A3B;"></span>
        </span>
        <span>100%</span>
      </div>
    `
    : `
      <div class="cal-legend">
        <span class="cal-legend-key">
          <span class="cal-legend-dot" style="background:var(--bg);border:1px solid var(--border);"></span>
          <span>Not done</span>
        </span>
        <span class="cal-legend-key">
          <span class="cal-legend-dot" style="background:#246E49;border:1px solid #1D5A3B;"></span>
          <span>Done</span>
        </span>
        <span>Tap day to toggle</span>
      </div>
    `;

  container.innerHTML = `
    <div class="cal-tooltip-wrap habit-cal-wrap">
      <div class="chart-tooltip cal-tooltip" role="tooltip" aria-hidden="true"></div>
      ${pillsHtml}
      <div class="cal-streak-line">
        🔥 ${stats.currentStreak}d streak &middot; This week: ${stats.weeklyRate}% &middot; This month: ${stats.monthlyRate}%
      </div>
      <div class="cal-header">
        <button class="move-btn" id="inlineHabCalPrev" type="button" aria-label="Previous month">&lsaquo;</button>
        <span class="cal-month-title">${escapeHtml(monthLabel)}</span>
        <button class="move-btn" id="inlineHabCalNext" type="button" aria-label="Next month">&rsaquo;</button>
      </div>
      <div class="cal-inspect" id="habitCalInspect"></div>
      <div class="cal-grid">${dows}${blanks}${cells}</div>
      ${footerHtml}
    </div>
  `;

  const wrap = container.querySelector(".cal-tooltip-wrap");
  const tooltip = container.querySelector(".cal-tooltip");
  const inspectEl = container.querySelector("#habitCalInspect");
  let hideTimer = null;

  const getDayInfo = (iso) =>
    isAll ? buildAllHabitsDayInfo(iso, activeHabits) : buildSingleHabitDayInfo(iso, singleHabit);

  const setInspect = (iso) => {
    inspectEl.innerHTML = getDayInfo(iso).inspectHtml;
  };

  const hideTooltip = () => {
    if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }
    tooltip.classList.remove("visible");
    tooltip.setAttribute("aria-hidden", "true");
  };

  const showTooltip = (sqEl, iso, autoHideMs = 0) => {
    if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }
    const info = getDayInfo(iso);
    inspectEl.innerHTML = info.inspectHtml;
    tooltip.innerHTML = info.tooltipHtml;
    tooltip.setAttribute("aria-hidden", "false");
    positionElementTooltip(wrap, sqEl, tooltip);
    if (autoHideMs > 0) {
      hideTimer = setTimeout(hideTooltip, autoHideMs);
    }
  };

  const defaultInspectDate =
    state.lastTappedCal && state.lastTappedCal.key === "habits"
      ? state.lastTappedCal.date
      : selected;
  setInspect(defaultInspectDate);

  if (
    state.lastTappedCal &&
    state.lastTappedCal.key === "habits" &&
    Date.now() - state.lastTappedCal.ts < 600
  ) {
    const tappedSq = container.querySelector(`[data-inline-cal-date="${state.lastTappedCal.date}"]`);
    const tappedDate = state.lastTappedCal.date;
    state.lastTappedCal = null;
    if (tappedSq) {
      requestAnimationFrame(() => showTooltip(tappedSq, tappedDate, 1800));
    }
  }

  container.querySelectorAll("[data-cal-filter]").forEach((pill) => {
    pill.addEventListener("click", () => {
      state.habitCalFilter = pill.dataset.calFilter;
      renderInlineHabitsCalendar(container, rerender);
    });
  });

  container.querySelector("#inlineHabCalPrev").addEventListener("click", () => {
    state.habitCalMonthOffset = (state.habitCalMonthOffset || 0) - 1;
    renderInlineHabitsCalendar(container, rerender);
  });

  container.querySelector("#inlineHabCalNext").addEventListener("click", () => {
    state.habitCalMonthOffset = (state.habitCalMonthOffset || 0) + 1;
    renderInlineHabitsCalendar(container, rerender);
  });

  container.querySelectorAll("[data-inline-cal-date]").forEach((sq) => {
    const iso = sq.dataset.inlineCalDate;
    sq.addEventListener("mouseenter", () => showTooltip(sq, iso, 0));
    sq.addEventListener("focus", () => showTooltip(sq, iso, 0));
    sq.addEventListener("mouseleave", () => {
      hideTooltip();
      setInspect(selected);
    });
    sq.addEventListener("blur", () => {
      hideTooltip();
      setInspect(selected);
    });
    sq.addEventListener("click", () => {
      state.lastTappedCal = { key: "habits", date: iso, ts: Date.now() };
      if (isAll) {
        state.selectedDate = iso;
        state.habitCalMonthOffset = 0;
        rerender();
      } else {
        state.habitLogs[iso] = state.habitLogs[iso] || {};
        const nextVal = !isHabitDone(iso, filter);
        state.habitLogs[iso][filter] = nextVal;
        persistState();
        rerender();
        postAction("toggleHabit", { date: iso, habitId: filter, completed: nextVal });
      }
    });
  });
}

export function renderHabitsView(root, { rerender, openSheet, closeSheet }) {
  const date = normalizeDateStr(state.selectedDate) || todayISO();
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

    <section class="reveal reveal-4">
      <div class="section-head">
        <span class="kicker">Habits Calendar</span>
        <span class="kicker">${state.habitCalFilter && state.habitCalFilter !== "all" ? "Tap to Toggle" : "Tap Day to Jump"}</span>
      </div>
      <div id="inlineHabitsCalendar" class="card"></div>
    </section>
  `;

  // Habit Detail Popup (Square-Dot Calendar + Trend Line Chart + Quick Actions)
  const openHabitDetailPopup = (habitId, monthOffset = 0) => {
    const habit = state.habits.find((h) => h.id === habitId);
    if (!habit) return;

    const anchor = normalizeDateStr(state.selectedDate) || todayISO();
    const baseDate = new Date(anchor + "T12:00:00");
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
        <div class="cal-tooltip-wrap habit-cal-wrap" id="popupCalWrap">
          <div class="chart-tooltip cal-tooltip" id="popupCalTooltip" role="tooltip" aria-hidden="true"></div>
          <div class="cal-header">
            <span class="kicker">${monthLabel}</span>
            <div class="move-btns">
              <button class="move-btn" id="calPrev" type="button" aria-label="Previous month">&lsaquo;</button>
              <button class="move-btn" id="calNext" type="button" aria-label="Next month">&rsaquo;</button>
            </div>
          </div>
          <div class="cal-inspect" id="popupCalInspect"></div>
          ${buildSquareCalendarHtml(habitId, viewYear, viewMonth)}
          <div class="cal-legend">
            <span class="cal-legend-key">
              <span class="cal-legend-dot" style="background:var(--bg);border:1px solid var(--border);"></span>
              <span>Not done</span>
            </span>
            <span class="cal-legend-key">
              <span class="cal-legend-dot" style="background:#246E49;border:1px solid #1D5A3B;"></span>
              <span>Done</span>
            </span>
            <span>Tap square to toggle</span>
          </div>
        </div>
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

    const popupWrap = panel.querySelector("#popupCalWrap");
    const popupTooltip = panel.querySelector("#popupCalTooltip");
    const popupInspect = panel.querySelector("#popupCalInspect");
    let popupHideTimer = null;

    const setPopupInspect = (iso) => {
      popupInspect.innerHTML = buildSingleHabitDayInfo(iso, habit).inspectHtml;
    };

    const hidePopupTooltip = () => {
      if (popupHideTimer) { clearTimeout(popupHideTimer); popupHideTimer = null; }
      popupTooltip.classList.remove("visible");
      popupTooltip.setAttribute("aria-hidden", "true");
    };

    const showPopupTooltip = (sqEl, iso, autoHideMs = 0) => {
      if (popupHideTimer) { clearTimeout(popupHideTimer); popupHideTimer = null; }
      const info = buildSingleHabitDayInfo(iso, habit);
      popupInspect.innerHTML = info.inspectHtml;
      popupTooltip.innerHTML = info.tooltipHtml;
      popupTooltip.setAttribute("aria-hidden", "false");
      positionElementTooltip(popupWrap, sqEl, popupTooltip);
      if (autoHideMs > 0) {
        popupHideTimer = setTimeout(hidePopupTooltip, autoHideMs);
      }
    };

    const popupDefaultDate =
      state.lastTappedCal && state.lastTappedCal.key === "habitPopup"
        ? state.lastTappedCal.date
        : anchor;
    setPopupInspect(popupDefaultDate);

    if (
      state.lastTappedCal &&
      state.lastTappedCal.key === "habitPopup" &&
      Date.now() - state.lastTappedCal.ts < 600
    ) {
      const tappedSq = panel.querySelector(`[data-cal-date="${state.lastTappedCal.date}"]`);
      const tappedDate = state.lastTappedCal.date;
      state.lastTappedCal = null;
      if (tappedSq) {
        requestAnimationFrame(() => showPopupTooltip(tappedSq, tappedDate, 1800));
      }
    }

    panel.querySelectorAll("[data-cal-date]").forEach((sq) => {
      const d = sq.dataset.calDate;
      sq.addEventListener("mouseenter", () => showPopupTooltip(sq, d, 0));
      sq.addEventListener("focus", () => showPopupTooltip(sq, d, 0));
      sq.addEventListener("mouseleave", () => {
        hidePopupTooltip();
        setPopupInspect(anchor);
      });
      sq.addEventListener("blur", () => {
        hidePopupTooltip();
        setPopupInspect(anchor);
      });
      sq.addEventListener("click", () => {
        state.habitLogs[d] = state.habitLogs[d] || {};
        const nextVal = !isHabitDone(d, habitId);
        state.habitLogs[d][habitId] = nextVal;
        state.lastTappedCal = { key: "habitPopup", date: d, ts: Date.now() };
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
      state.habitCalMonthOffset = 0;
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

  renderInlineHabitsCalendar(root.querySelector("#inlineHabitsCalendar"), rerender);
}
