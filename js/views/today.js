import { getEmotionByScore } from "../config.js";
import {
  state,
  getActiveHabits,
  isHabitDone,
  getMoodForDate,
  getOverallHabitCompletion,
  getGlobalStreak,
  loadSampleData,
  escapeHtml,
  persistState,
  formatAxisDate
} from "../state.js";
import { postAction } from "../api.js";

export function openCommentsPopup({ openSheet, closeSheet, navigate }) {
  const entries = [...state.moods].sort((a, b) => b.date.localeCompare(a.date));
  const withNotes = entries.filter((m) => (m.note && m.note.trim()) || (m.tags && m.tags.length));
  const list = entries; // Show all entries, highlighting notes

  openSheet(`
    <div class="sheet-handle"></div>
    <div class="sheet-head">
      <h2>Comments &amp; Journal Log</h2>
      <button class="close-btn" id="closeComments" type="button" aria-label="Close">&times;</button>
    </div>
    <p class="helper-text">${withNotes.length} entries with notes across ${entries.length} logged days. Tap any day to edit it.</p>

    <div class="comment-list">
      ${list.length ? list.map((m) => {
        const emo = getEmotionByScore(m.score);
        return `
          <button class="comment-item" data-date="${m.date}" type="button">
            <div class="comment-top">
              <span>${formatAxisDate(m.date)} · ${m.date}</span>
              <span class="comment-score">${emo ? emo.emoji : ""} ${m.score}/10</span>
            </div>
            <div class="comment-body">${m.note ? escapeHtml(m.note) : `<span style="color:var(--text-muted);font-style:italic;">No comment — ${emo ? emo.label : ""}</span>`}</div>
            ${m.tags?.length ? `<div class="comment-tags">${m.tags.join(" · ")}</div>` : ""}
          </button>
        `;
      }).join("") : `<div class="empty-box">No mood entries logged yet.</div>`}
    </div>
  `);

  const panel = document.getElementById("sheetPanel");
  panel.querySelector("#closeComments").addEventListener("click", closeSheet);
  panel.querySelectorAll(".comment-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.selectedDate = btn.dataset.date;
      closeSheet();
      navigate("mood");
    });
  });
}

export function renderTrendChart(container, inspectEl, moods, range, onSelectRange) {
  const sorted = [...moods].sort((a, b) => a.date.localeCompare(b.date));
  const list = range === "all" ? sorted : sorted.slice(-Number(range));

  if (!list.length) {
    inspectEl.innerHTML = "<span>No mood entries yet</span><span></span>";
    container.innerHTML = `
      <div class="empty-box">
        <p style="margin:0 0 12px;">Log your first mood to unlock your emotional trend curve.</p>
        <button id="sampleDataBtn" class="ghost-btn" type="button">Load Sample Week</button>
      </div>`;
    container.querySelector("#sampleDataBtn")?.addEventListener("click", () => {
      loadSampleData();
      onSelectRange(range, true);
    });
    return;
  }

  const W = 440, H = 170;
  const padL = 24, padR = 14, padT = 16, padB = 24;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const xFor = (i) => (list.length === 1 ? padL + plotW / 2 : padL + (i / (list.length - 1)) * plotW);
  const yFor = (s) => padT + plotH - ((s - 1) / 9) * plotH;

  const avg = list.reduce((sum, m) => sum + Number(m.score), 0) / list.length;
  const avgY = yFor(avg);

  const pts = list.map((m, i) => ({ x: xFor(i), y: yFor(m.score), ...m }));
  const linePath = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  const areaPath = `${linePath} L ${pts[pts.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${pts[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;

  const grid = [1, 5, 10].map((t) => {
    const y = yFor(t);
    return `
      <line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#DCD7CC" stroke-dasharray="2 3" />
      <text x="${padL - 7}" y="${y + 3}" text-anchor="end" font-family="JetBrains Mono" font-size="10" fill="#666258">${t}</text>
    `;
  }).join("");

  const nodes = pts.map((p, idx) => `
    <g class="pt" data-idx="${idx}" style="cursor:pointer;">
      <circle cx="${p.x}" cy="${p.y}" r="14" fill="transparent" />
      <circle cx="${p.x}" cy="${p.y}" r="4.5" fill="#FCFBF7" stroke="#D94625" stroke-width="2.2" />
    </g>
  `).join("");

  container.innerHTML = `
    <svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Mood trend chart">
      <defs>
        <linearGradient id="tandemGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#D94625" stop-opacity="0.22" />
          <stop offset="100%" stop-color="#D94625" stop-opacity="0.0" />
        </linearGradient>
      </defs>
      ${grid}
      <line x1="${padL}" y1="${avgY}" x2="${W - padR}" y2="${avgY}" stroke="#161614" stroke-opacity="0.22" stroke-dasharray="4 4" />
      ${list.length > 1 ? `<path d="${areaPath}" fill="url(#tandemGrad)" />` : ""}
      ${list.length > 1 ? `<path d="${linePath}" fill="none" stroke="#D94625" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />` : ""}
      ${nodes}
      <text x="${padL}" y="${H - 4}" font-family="JetBrains Mono" font-size="10" fill="#666258">${formatAxisDate(list[0].date)}</text>
      ${list.length > 1 ? `<text x="${W - padR}" y="${H - 4}" text-anchor="end" font-family="JetBrains Mono" font-size="10" fill="#666258">${formatAxisDate(list[list.length - 1].date)}</text>` : ""}
    </svg>
  `;

  const inspect = (idx) => {
    const m = list[idx];
    const emo = getEmotionByScore(m.score);
    inspectEl.innerHTML = `
      <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"><strong>${formatAxisDate(m.date)}</strong> · ${emo ? emo.emoji + " " + emo.short : ""}${m.note ? " — " + escapeHtml(m.note) : ""}</span>
      <strong style="flex-shrink:0;">${m.score}/10</strong>
    `;
  };

  inspect(list.length - 1);
  container.querySelectorAll(".pt").forEach((el) => {
    const idx = Number(el.dataset.idx);
    el.addEventListener("click", () => inspect(idx));
    el.addEventListener("mouseenter", () => inspect(idx));
  });
}

export function renderTodayView(root, { navigate, rerender, openSheet, closeSheet }) {
  const date = state.selectedDate;
  const mood = getMoodForDate(date);
  const emo = mood ? getEmotionByScore(mood.score) : null;

  const activeHabits = getActiveHabits();
  const doneCount = activeHabits.filter((h) => isHabitDone(date, h.id)).length;
  const pct = activeHabits.length ? Math.round((doneCount / activeHabits.length) * 100) : 0;

  const recent7 = [...state.moods].sort((a, b) => a.date.localeCompare(b.date)).slice(-7);
  const avgMood = recent7.length
    ? (recent7.reduce((s, m) => s + Number(m.score), 0) / recent7.length).toFixed(1)
    : "—";

  root.innerHTML = `
    <section class="reveal">
      <div class="section-head">
        <span class="kicker">Today's Summary</span>
        <button id="openCommentsBtn" class="link-btn" type="button">💬 Comments Log (${state.moods.length})</button>
      </div>

      <button id="goMoodCard" class="card card-btn" type="button" style="margin-bottom: 12px;">
        <div class="mood-summary-row">
          <span class="mood-emoji-lg">${emo ? emo.emoji : "🌤️"}</span>
          <div style="flex:1;min-width:0;">
            <p class="mood-summary-title">${emo ? emo.label : "How are you feeling?"}</p>
            <div class="mood-summary-meta">
              ${mood ? `Mood ${mood.score}/10${mood.tags?.length ? " · " + mood.tags.join(" ") : ""}` : "Tap to log today's emotion & thought"}
            </div>
          </div>
          <span class="kicker" style="color:var(--accent-text);">Log &rsaquo;</span>
        </div>
        ${mood?.note ? `<p class="mood-note-preview">“${escapeHtml(mood.note)}”</p>` : ""}
      </button>

      <div class="card">
        <div class="section-head" style="margin-bottom: 4px;">
          <span class="kicker">Habits · ${doneCount} of ${activeHabits.length} Done (${pct}%)</span>
          <button id="goHabitsBtn" class="link-btn" type="button">Open Zone &rsaquo;</button>
        </div>
        <div class="progress-track">
          <div class="progress-fill" style="width:${pct}%;"></div>
        </div>
        <div class="chip-row" id="quickHabitChips">
          ${activeHabits.length ? activeHabits.map((h) => {
            const done = isHabitDone(date, h.id);
            return `<button class="mini-chip ${done ? "done" : ""}" data-hid="${h.id}" type="button">
              <span>${done ? "✓" : h.emoji}</span>
              <span>${escapeHtml(h.name)}</span>
            </button>`;
          }).join("") : `<span class="helper-text">No active habits yet. Open Habits to add one.</span>`}
        </div>
      </div>
    </section>

    <section class="reveal reveal-2">
      <div class="telemetry">
        <div class="metric">
          <span class="metric-label">Mood (7D)</span>
          <span class="metric-val">${avgMood}</span>
          <span class="metric-sub">out of 10</span>
        </div>
        <div class="metric">
          <span class="metric-label">Habits (7D)</span>
          <span class="metric-val">${getOverallHabitCompletion(7)}%</span>
          <span class="metric-sub">completion</span>
        </div>
        <div class="metric">
          <span class="metric-label">Streak</span>
          <span class="metric-val">${getGlobalStreak()}d</span>
          <span class="metric-sub">🔥 active</span>
        </div>
      </div>
    </section>

    <section class="reveal reveal-3">
      <div class="section-head">
        <span class="kicker">Overview Trend</span>
        <div class="range-tabs" role="tablist">
          ${["7", "14", "30", "all"].map((r) => `
            <button class="range-tab ${state.chartRange === r ? "active" : ""}" data-range="${r}" type="button">${r.toUpperCase()}${r === "all" ? "" : "D"}</button>
          `).join("")}
        </div>
      </div>
      <div id="todayChartInspect" class="chart-inspect"></div>
      <div id="todayChartBox" class="card"></div>
    </section>
  `;

  root.querySelector("#goMoodCard").addEventListener("click", () => navigate("mood"));
  root.querySelector("#goHabitsBtn").addEventListener("click", () => navigate("habits"));
  root.querySelector("#openCommentsBtn").addEventListener("click", () => {
    openCommentsPopup({ openSheet, closeSheet, navigate });
  });

  root.querySelectorAll("#quickHabitChips .mini-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      const hid = chip.dataset.hid;
      state.habitLogs[date] = state.habitLogs[date] || {};
      const nextVal = !isHabitDone(date, hid);
      state.habitLogs[date][hid] = nextVal;
      persistState();
      rerender();
      postAction("toggleHabit", { date, habitId: hid, completed: nextVal });
    });
  });

  root.querySelectorAll(".range-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      state.chartRange = tab.dataset.range;
      rerender();
    });
  });

  renderTrendChart(
    root.querySelector("#todayChartBox"),
    root.querySelector("#todayChartInspect"),
    state.moods,
    state.chartRange,
    (_, reload) => { if (reload) rerender(); }
  );
}
