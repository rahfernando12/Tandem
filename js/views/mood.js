import { EMOTIONS, FEELING_TAGS, getEmotionByScore } from "../config.js";
import {
  state,
  todayISO,
  normalizeDateStr,
  formatTooltipDate,
  getMoodForDate,
  getMoodStreaks,
  persistState,
  escapeHtml
} from "../state.js";
import { postAction } from "../api.js";
import { renderTrendChart, openCommentsPopup, positionElementTooltip } from "./today.js";

const MOOD_CAL_PALETTE = {
  1:  { bg: "#C0392B", fg: "#FCFBF7" },
  2:  { bg: "#D4523B", fg: "#FCFBF7" },
  3:  { bg: "#E0704A", fg: "#161614" },
  4:  { bg: "#E89352", fg: "#161614" },
  5:  { bg: "#E6B85C", fg: "#161614" },
  6:  { bg: "#C5C96B", fg: "#161614" },
  7:  { bg: "#94BC6E", fg: "#161614" },
  8:  { bg: "#64A66B", fg: "#161614" },
  9:  { bg: "#3E8C5E", fg: "#FCFBF7" },
  10: { bg: "#246E49", fg: "#FCFBF7" }
};

function buildMoodDayInfo(iso) {
  const entry = getMoodForDate(iso);
  const dateLabel = formatTooltipDate(iso);
  if (!entry) {
    return {
      tooltipHtml: `
        <div class="chart-tooltip-row">
          <span class="chart-tooltip-date">${escapeHtml(dateLabel)}</span>
          <span class="chart-tooltip-date">Not logged</span>
        </div>
      `,
      inspectHtml: `<span><strong>${escapeHtml(dateLabel)}</strong> &middot; Not logged</span><span></span>`
    };
  }
  const emo = getEmotionByScore(entry.score);
  const rawNote = (entry.note || "").trim();
  const noteSnippet = rawNote.length > 42 ? rawNote.slice(0, 42).trimEnd() + "…" : rawNote;
  const emoLabel = emo ? `${emo.emoji} ${entry.score}/10 · ${emo.short}` : `${entry.score}/10`;

  return {
    tooltipHtml: `
      <div class="chart-tooltip-row">
        <span class="chart-tooltip-date">${escapeHtml(dateLabel)}</span>
        <span class="chart-tooltip-score">${escapeHtml(emoLabel)}</span>
      </div>
      ${noteSnippet ? `<div class="chart-tooltip-note">${escapeHtml(noteSnippet)}</div>` : ""}
    `,
    inspectHtml: `
      <span class="cal-inspect-main"><strong>${escapeHtml(dateLabel)}</strong> &middot; ${escapeHtml(emoLabel)}${noteSnippet ? " — " + escapeHtml(noteSnippet) : ""}</span>
      <strong style="flex-shrink:0;">${entry.score}/10</strong>
    `
  };
}

function renderMoodCalendarCard(container, rerender) {
  const today = todayISO();
  const selected = normalizeDateStr(state.selectedDate) || today;
  const baseDate = new Date(selected + "T12:00:00");
  baseDate.setDate(1);
  baseDate.setMonth(baseDate.getMonth() + (state.moodCalMonthOffset || 0));

  const viewYear = baseDate.getFullYear();
  const viewMonth = baseDate.getMonth();
  const monthLabel = baseDate.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const startOffset = (new Date(viewYear, viewMonth, 1).getDay() + 6) % 7;

  const { currentStreak, weeklyCount, monthlyCount } = getMoodStreaks(viewYear, viewMonth);

  const dows = ["M", "T", "W", "T", "F", "S", "S"].map((d) => `<div class="cal-dow">${d}</div>`).join("");
  const blanks = Array.from({ length: startOffset }, () => `<div class="cal-sq empty"></div>`).join("");

  let cells = "";
  for (let day = 1; day <= daysInMonth; day++) {
    const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const entry = getMoodForDate(iso);
    const isToday = iso === today;
    const isSelected = iso === selected;
    const isFuture = iso > today;

    let styleAttr = "";
    let loggedClass = "";
    if (entry && MOOD_CAL_PALETTE[Number(entry.score)]) {
      const c = MOOD_CAL_PALETTE[Number(entry.score)];
      styleAttr = `style="background:${c.bg};border-color:${c.bg};color:${c.fg};font-weight:700;"`;
      loggedClass = "mood-logged";
    }

    cells += `
      <button
        class="cal-sq ${loggedClass} ${isToday ? "today-sq" : ""} ${isSelected ? "selected-sq" : ""} ${isFuture && !entry ? "future-sq" : ""}"
        data-mood-cal-date="${iso}"
        type="button"
        ${styleAttr}
        aria-label="${iso}${entry ? `, mood ${entry.score} out of 10` : ", not logged"}">
        ${day}
      </button>
    `;
  }

  const legendSwatches = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
    .map((s) => `<span class="cal-legend-step" style="background:${MOOD_CAL_PALETTE[s].bg};"></span>`)
    .join("");

  container.innerHTML = `
    <div class="cal-tooltip-wrap">
      <div class="chart-tooltip cal-tooltip" role="tooltip" aria-hidden="true"></div>
      <div class="cal-header">
        <button class="move-btn" id="moodCalPrev" type="button" aria-label="Previous month">&lsaquo;</button>
        <span class="cal-month-title">${escapeHtml(monthLabel)}</span>
        <button class="move-btn" id="moodCalNext" type="button" aria-label="Next month">&rsaquo;</button>
      </div>
      <div class="cal-streak-line">
        🔥 ${currentStreak}d streak &middot; This week: ${weeklyCount}/7 &middot; This month: ${monthlyCount}d
      </div>
      <div class="cal-inspect" id="moodCalInspect"></div>
      <div class="cal-grid">${dows}${blanks}${cells}</div>
      <div class="cal-legend">
        <span>1 (Rough)</span>
        <span class="cal-legend-bar" aria-hidden="true">${legendSwatches}</span>
        <span>10 (Peak)</span>
      </div>
    </div>
  `;

  const wrap = container.querySelector(".cal-tooltip-wrap");
  const tooltip = container.querySelector(".cal-tooltip");
  const inspectEl = container.querySelector("#moodCalInspect");
  let hideTimer = null;

  const setInspect = (iso) => {
    inspectEl.innerHTML = buildMoodDayInfo(iso).inspectHtml;
  };

  const hideTooltip = () => {
    if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }
    tooltip.classList.remove("visible");
    tooltip.setAttribute("aria-hidden", "true");
  };

  const showTooltip = (sqEl, iso, autoHideMs = 0) => {
    if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }
    const info = buildMoodDayInfo(iso);
    inspectEl.innerHTML = info.inspectHtml;
    tooltip.innerHTML = info.tooltipHtml;
    tooltip.setAttribute("aria-hidden", "false");
    positionElementTooltip(wrap, sqEl, tooltip);
    if (autoHideMs > 0) {
      hideTimer = setTimeout(hideTooltip, autoHideMs);
    }
  };

  setInspect(selected);

  // Brief anchored tooltip after mobile tap re-render
  if (
    state.lastTappedCal &&
    state.lastTappedCal.key === "mood" &&
    Date.now() - state.lastTappedCal.ts < 600
  ) {
    const tappedSq = container.querySelector(`[data-mood-cal-date="${state.lastTappedCal.date}"]`);
    const tappedDate = state.lastTappedCal.date;
    state.lastTappedCal = null;
    if (tappedSq) {
      requestAnimationFrame(() => showTooltip(tappedSq, tappedDate, 1800));
    }
  }

  container.querySelector("#moodCalPrev").addEventListener("click", () => {
    state.moodCalMonthOffset = (state.moodCalMonthOffset || 0) - 1;
    renderMoodCalendarCard(container, rerender);
  });

  container.querySelector("#moodCalNext").addEventListener("click", () => {
    state.moodCalMonthOffset = (state.moodCalMonthOffset || 0) + 1;
    renderMoodCalendarCard(container, rerender);
  });

  container.querySelectorAll("[data-mood-cal-date]").forEach((sq) => {
    const iso = sq.dataset.moodCalDate;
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
      state.selectedDate = iso;
      state.moodCalMonthOffset = 0;
      state.lastTappedCal = { key: "mood", date: iso, ts: Date.now() };
      rerender();
    });
  });
}

export function renderMoodView(root, { rerender, openSheet, closeSheet, navigate }) {
  const date = normalizeDateStr(state.selectedDate) || todayISO();
  const existing = getMoodForDate(date);

  let selectedScore = existing ? Number(existing.score) : null;
  let selectedTags = existing && Array.isArray(existing.tags) ? [...existing.tags] : [];

  root.innerHTML = `
    <section class="reveal">
      <div class="section-head">
        <div>
          <span class="kicker">Mood Zone</span>
          <h2 class="page-title">How are you feeling?</h2>
        </div>
        <button id="moodCommentsBtn" class="ghost-btn" type="button">💬 Log (${state.moods.length})</button>
      </div>

      <div class="emotion-grid" id="emotionGrid" role="radiogroup" aria-label="Select your mood">
        ${EMOTIONS.map((e) => `
          <button
            class="emotion-tile ${selectedScore === e.score ? "selected" : ""}"
            data-score="${e.score}"
            type="button"
            role="radio"
            aria-checked="${selectedScore === e.score}">
            <span class="emotion-emoji">${e.emoji}</span>
            <span class="emotion-text">
              <span class="emotion-label">${e.label}</span>
              <span class="emotion-score">Level ${e.score}/10</span>
            </span>
          </button>
        `).join("")}
      </div>
    </section>

    <section class="reveal reveal-2">
      <div class="section-head">
        <span class="kicker">Add Feeling Tags</span>
        <span class="kicker">Optional</span>
      </div>
      <div class="chip-row" id="tagRow">
        ${FEELING_TAGS.map((tag) => `
          <button class="tag-btn ${selectedTags.includes(tag) ? "selected" : ""}" data-tag="${tag}" type="button">${tag}</button>
        `).join("")}
      </div>
    </section>

    <section class="reveal reveal-3">
      <div class="section-head">
        <span class="kicker">Thought Log</span>
        <span id="moodSaveStatus" class="kicker">${existing ? "Logged" : "Unsaved"}</span>
      </div>
      <div class="form-row">
        <input id="moodNoteInput" class="text-input" type="text" maxlength="160" placeholder="What shaped your day?" value="${escapeHtml(existing?.note || "")}">
        <button id="saveMoodBtn" class="cta-btn accent" type="button" ${selectedScore ? "" : "disabled"}>${existing ? "Update" : "Save"}</button>
      </div>
    </section>

    <section class="reveal reveal-4">
      <div class="section-head">
        <span class="kicker">Emotional Trend</span>
        <div class="range-tabs">
          ${["7", "14", "30", "all"].map((r) => `
            <button class="range-tab ${state.chartRange === r ? "active" : ""}" data-range="${r}" type="button">${r.toUpperCase()}${r === "all" ? "" : "D"}</button>
          `).join("")}
        </div>
      </div>
      <div id="moodChartInspect" class="chart-inspect"></div>
      <div id="moodChartBox" class="card"></div>
    </section>

    <section class="reveal reveal-4">
      <div class="section-head">
        <span class="kicker">Mood Calendar</span>
        <span class="kicker">Tap Day to View</span>
      </div>
      <div id="moodCalendarCard" class="card"></div>
    </section>
  `;

  const saveBtn = root.querySelector("#saveMoodBtn");
  const statusEl = root.querySelector("#moodSaveStatus");
  const noteInput = root.querySelector("#moodNoteInput");
  const moodCalCard = root.querySelector("#moodCalendarCard");

  root.querySelector("#moodCommentsBtn").addEventListener("click", () => {
    openCommentsPopup({ openSheet, closeSheet, navigate });
  });

  root.querySelectorAll(".emotion-tile").forEach((tile) => {
    tile.addEventListener("click", () => {
      selectedScore = Number(tile.dataset.score);
      root.querySelectorAll(".emotion-tile").forEach((t) => {
        const active = Number(t.dataset.score) === selectedScore;
        t.classList.toggle("selected", active);
        t.setAttribute("aria-checked", String(active));
      });
      saveBtn.disabled = false;
      statusEl.textContent = "Ready to save";
    });
  });

  root.querySelectorAll(".tag-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tag = btn.dataset.tag;
      if (selectedTags.includes(tag)) {
        selectedTags = selectedTags.filter((t) => t !== tag);
      } else {
        selectedTags.push(tag);
      }
      btn.classList.toggle("selected");
    });
  });

  saveBtn.addEventListener("click", async () => {
    if (!selectedScore) return;
    const entry = {
      date,
      score: selectedScore,
      tags: selectedTags,
      note: noteInput.value.trim()
    };
    const idx = state.moods.findIndex((m) => m.date === date);
    if (idx >= 0) state.moods[idx] = entry;
    else state.moods.push(entry);
    persistState();
    statusEl.textContent = "Saved ✓";
    saveBtn.textContent = "Update";
    renderTrendChart(
      root.querySelector("#moodChartBox"),
      root.querySelector("#moodChartInspect"),
      state.moods,
      state.chartRange,
      (_, reload) => { if (reload) rerender(); }
    );
    renderMoodCalendarCard(moodCalCard, rerender);
    await postAction("logMood", entry);
  });

  root.querySelectorAll(".range-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      state.chartRange = tab.dataset.range;
      rerender();
    });
  });

  renderTrendChart(
    root.querySelector("#moodChartBox"),
    root.querySelector("#moodChartInspect"),
    state.moods,
    state.chartRange,
    (_, reload) => { if (reload) rerender(); }
  );

  renderMoodCalendarCard(moodCalCard, rerender);
}
