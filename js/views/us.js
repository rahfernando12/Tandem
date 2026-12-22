import { getEmotionByScore } from "../config.js";
import {
  state,
  todayISO,
  addDays,
  formatShortDate,
  formatAxisDate,
  getActiveHabits,
  isHabitDone,
  getMoodForDate,
  getOverallHabitCompletion,
  getPartnerActiveHabits,
  isPartnerHabitDone,
  getPartnerMoodForDate,
  getPartnerHabitStreak,
  getPartnerOverallHabitCompletion,
  escapeHtml
} from "../state.js";

function compute7DayAvgMood(moods) {
  if (!Array.isArray(moods) || !moods.length) return "—";
  const end = todayISO();
  const start = addDays(end, -6);
  const recent = moods.filter((m) => m.date >= start && m.date <= end && !isNaN(Number(m.score)));
  if (!recent.length) return "—";
  const avg = recent.reduce((sum, m) => sum + Number(m.score), 0) / recent.length;
  return avg.toFixed(1);
}

function renderDualMoodChart(container, inspectEl, primaryName, partnerName, rangeDays) {
  const days = Number(rangeDays) || 7;
  const today = todayISO();
  const endDate = state.selectedDate && state.selectedDate <= today ? state.selectedDate : today;

  const dates = [];
  for (let i = days - 1; i >= 0; i--) {
    dates.push(addDays(endDate, -i));
  }

  const primaryMap = new Map(state.moods.map((m) => [m.date, Number(m.score)]));
  const partnerMap = new Map((state.partner?.moods || []).map((m) => [m.date, Number(m.score)]));

  const hasAny = dates.some((d) => primaryMap.has(d) || partnerMap.has(d));
  if (!hasAny) {
    inspectEl.innerHTML = `
      <span>No mood scores logged in this ${days}D window</span>
      <span></span>
    `;
    container.innerHTML = `
      <div class="empty-box" style="padding: 20px 10px;">
        <p style="margin:0;">Log moods across the last ${days} days to compare trends side-by-side.</p>
      </div>
    `;
    return;
  }

  const W = 440;
  const H = 176;
  const padL = 26;
  const padR = 14;
  const padT = 16;
  const padB = 24;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const xFor = (i) => (dates.length === 1 ? padL + plotW / 2 : padL + (i / (dates.length - 1)) * plotW);
  const yFor = (score) => padT + plotH - ((score - 1) / 9) * plotH;

  const primaryPts = [];
  const partnerPts = [];
  dates.forEach((d, idx) => {
    const x = xFor(idx);
    if (primaryMap.has(d)) {
      const s = primaryMap.get(d);
      primaryPts.push({ idx, date: d, score: s, x, y: yFor(s) });
    }
    if (partnerMap.has(d)) {
      const s = partnerMap.get(d);
      partnerPts.push({ idx, date: d, score: s, x, y: yFor(s) });
    }
  });

  const buildPath = (pts) =>
    pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");

  const grid = [1, 5, 10].map((v) => {
    const y = yFor(v);
    return `
      <line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#DCD7CC" stroke-dasharray="2 3" />
      <text x="${padL - 7}" y="${y + 3}" text-anchor="end" font-family="JetBrains Mono" font-size="10" fill="#666258">${v}</text>
    `;
  }).join("");

  const midIdx = Math.floor((dates.length - 1) / 2);
  const hitWidth = dates.length > 1 ? plotW / (dates.length - 1) : plotW;

  const hitColumns = dates.map((d, idx) => {
    const x = xFor(idx);
    const rectX = Math.max(padL - 6, x - hitWidth / 2);
    const rectW = Math.min(W - padR + 6 - rectX, hitWidth);
    return `<rect class="us-hit-col" data-idx="${idx}" x="${rectX.toFixed(1)}" y="${padT - 6}" width="${Math.max(10, rectW).toFixed(1)}" height="${plotH + 12}" fill="transparent" style="cursor:pointer;" />`;
  }).join("");

  const partnerLine = partnerPts.length > 1
    ? `<path d="${buildPath(partnerPts)}" fill="none" stroke="#2A6F4E" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />`
    : "";
  const primaryLine = primaryPts.length > 1
    ? `<path d="${buildPath(primaryPts)}" fill="none" stroke="#D94625" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />`
    : "";

  const partnerNodes = partnerPts.map((p) =>
    `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${days >= 30 ? 3.2 : 4.2}" fill="#FCFBF7" stroke="#2A6F4E" stroke-width="2" pointer-events="none" />`
  ).join("");

  const primaryNodes = primaryPts.map((p) =>
    `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${days >= 30 ? 3.2 : 4.2}" fill="#FCFBF7" stroke="#D94625" stroke-width="2" pointer-events="none" />`
  ).join("");

  container.innerHTML = `
    <div class="us-chart-legend">
      <span class="us-legend-item">
        <span class="us-legend-swatch"></span>
        <span>${escapeHtml(primaryName)}</span>
      </span>
      <span class="us-legend-item">
        <span class="us-legend-swatch partner"></span>
        <span>${escapeHtml(partnerName)}</span>
      </span>
    </div>
    <svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Dual-line mood trend chart">
      ${grid}
      <line id="usGuideLine" x1="${xFor(dates.length - 1).toFixed(1)}" y1="${padT}" x2="${xFor(dates.length - 1).toFixed(1)}" y2="${padT + plotH}" stroke="#161614" stroke-opacity="0.22" stroke-dasharray="3 3" pointer-events="none" />
      ${partnerLine}
      ${primaryLine}
      ${partnerNodes}
      ${primaryNodes}
      ${hitColumns}
      <text x="${padL}" y="${H - 4}" font-family="JetBrains Mono" font-size="10" fill="#666258">${formatAxisDate(dates[0])}</text>
      ${dates.length > 4 ? `<text x="${xFor(midIdx).toFixed(1)}" y="${H - 4}" text-anchor="middle" font-family="JetBrains Mono" font-size="10" fill="#666258">${formatAxisDate(dates[midIdx])}</text>` : ""}
      <text x="${W - padR}" y="${H - 4}" text-anchor="end" font-family="JetBrains Mono" font-size="10" fill="#666258">${formatAxisDate(dates[dates.length - 1])}</text>
    </svg>
  `;

  const guideLine = container.querySelector("#usGuideLine");

  const inspectDate = (idx) => {
    const d = dates[idx];
    const x = xFor(idx).toFixed(1);
    if (guideLine) {
      guideLine.setAttribute("x1", x);
      guideLine.setAttribute("x2", x);
    }

    const pScore = primaryMap.has(d) ? primaryMap.get(d) : null;
    const ptScore = partnerMap.has(d) ? partnerMap.get(d) : null;
    const pEmo = pScore != null ? getEmotionByScore(pScore) : null;
    const ptEmo = ptScore != null ? getEmotionByScore(ptScore) : null;

    inspectEl.innerHTML = `
      <span style="color:var(--text-muted);">${formatAxisDate(d)}</span>
      <span class="us-inspect-pair">
        <span class="us-inspect-pill primary">
          <span class="us-dot"></span>
          <span>${pEmo ? pEmo.emoji : "—"}</span>
          <strong>${pScore != null ? `${pScore}/10` : "—"}</strong>
        </span>
        <span class="us-inspect-pill partner">
          <span class="us-dot partner"></span>
          <span>${ptEmo ? ptEmo.emoji : "—"}</span>
          <strong>${ptScore != null ? `${ptScore}/10` : "—"}</strong>
        </span>
      </span>
    `;
  };

  // Default to selectedDate if within axis, otherwise latest date with data
  let defaultIdx = dates.indexOf(state.selectedDate);
  if (defaultIdx === -1) {
    for (let i = dates.length - 1; i >= 0; i--) {
      if (primaryMap.has(dates[i]) || partnerMap.has(dates[i])) {
        defaultIdx = i;
        break;
      }
    }
  }
  if (defaultIdx < 0) defaultIdx = dates.length - 1;
  inspectDate(defaultIdx);

  container.querySelectorAll(".us-hit-col").forEach((col) => {
    const idx = Number(col.dataset.idx);
    col.addEventListener("click", () => inspectDate(idx));
    col.addEventListener("mouseenter", () => inspectDate(idx));
    col.addEventListener("touchstart", () => inspectDate(idx), { passive: true });
  });
}

export function renderUsView(root, { rerender }) {
  // Empty / Unconnected State
  if (!state.partner) {
    root.innerHTML = `
      <section class="reveal">
        <div class="section-head">
          <div>
            <span class="kicker">Partner Ledger</span>
            <h2 class="page-title">Us</h2>
          </div>
          <span class="kicker">Read-Only</span>
        </div>

        <div class="card us-setup-card">
          <div>
            <span class="kicker" style="color:var(--partner-accent);">Partner Not Connected</span>
            <h3 style="margin:6px 0 6px; font-family:var(--font-display); font-size:21px; font-weight:800;">Connect two Tandem ledgers</h3>
            <p class="helper-text" style="font-size:13px; line-height:1.5;">
              Share daily mood scores (never private notes or tags) and read-only habit progress via your Google Apps Script backend.
            </p>
          </div>

          <ol class="us-setup-steps">
            <li>Open your Google Sheet &rarr; <strong>Extensions &rarr; Apps Script &rarr; Project Settings &rarr; Script Properties</strong>.</li>
            <li>Add <code class="us-code">USER_TOKENS</code> mapping each person&rsquo;s secret PIN to their user ID, e.g. <code class="us-code">{"pin-a":"husband","pin-b":"wife"}</code>.</li>
            <li>Add <code class="us-code">USER_PROFILES</code> mapping each user ID to a display name and partner ID, e.g. <code class="us-code">{"husband":{"name":"Rayan","partnerId":"wife"},"wife":{"name":"Partner","partnerId":"husband"}}</code>.</li>
            <li>Enter your personal token in <strong>Menu &rarr; Google Sheets Backend</strong> and tap <strong>Save &amp; Sync Sheet</strong>.</li>
          </ol>

          <button id="usOpenSyncBtn" class="cta-btn full-width" type="button">Open Sync Settings</button>
        </div>
      </section>
    `;

    root.querySelector("#usOpenSyncBtn")?.addEventListener("click", () => {
      document.getElementById("syncBtn")?.click();
    });
    return;
  }

  const date = state.selectedDate;
  const primaryName = (state.profile && state.profile.name) || "You";
  const partnerName = state.partner.name || "Partner";

  // Section 1: Side-by-Side Daily Snapshot data (strictly NO notes or tags)
  const myMood = getMoodForDate(date);
  const myEmo = myMood ? getEmotionByScore(myMood.score) : null;
  const myHabits = getActiveHabits();
  const myDone = myHabits.filter((h) => isHabitDone(date, h.id)).length;
  const myPct = myHabits.length ? Math.round((myDone / myHabits.length) * 100) : 0;

  const partnerMood = getPartnerMoodForDate(date);
  const partnerEmo = partnerMood ? getEmotionByScore(partnerMood.score) : null;
  const partnerHabits = getPartnerActiveHabits();
  const partnerDone = partnerHabits.filter((h) => isPartnerHabitDone(date, h.id)).length;
  const partnerPct = partnerHabits.length ? Math.round((partnerDone / partnerHabits.length) * 100) : 0;

  // Section 4: 7-Day Consistency data
  const myAvg7 = compute7DayAvgMood(state.moods);
  const partnerAvg7 = compute7DayAvgMood(state.partner.moods);
  const myRate7 = getOverallHabitCompletion(7);
  const partnerRate7 = getPartnerOverallHabitCompletion(7);

  const activeRange = ["7", "14", "30"].includes(String(state.usChartRange)) ? String(state.usChartRange) : "7";

  root.innerHTML = `
    <!-- SECTION 1: SIDE-BY-SIDE DAILY SNAPSHOT -->
    <section class="reveal">
      <div class="section-head">
        <div>
          <span class="kicker">Daily Snapshot &middot; ${escapeHtml(formatShortDate(date))}</span>
          <h2 class="page-title">${escapeHtml(primaryName)} &amp; ${escapeHtml(partnerName)}</h2>
        </div>
        <span class="kicker">Read-Only</span>
      </div>

      <div class="us-ledger-card">
        <div class="us-snapshot-grid">
          <!-- Primary User Column -->
          <div class="us-col">
            <div class="us-person-head">
              <span class="us-dot"></span>
              <span class="us-person-name">${escapeHtml(primaryName)}</span>
            </div>

            <div class="us-mood-block">
              <span class="us-mood-emoji">${myEmo ? myEmo.emoji : "—"}</span>
              <div style="min-width:0;">
                <div class="us-mood-score">
                  ${myMood ? `${myMood.score}<span class="us-mood-denom">/10</span>` : "—"}
                </div>
                <div class="us-mood-caption">${myEmo ? escapeHtml(myEmo.short) : "Not logged"}</div>
              </div>
            </div>

            <div class="us-habit-block">
              <span class="metric-label">Habits</span>
              <div class="us-habit-head">
                <span class="us-habit-count">${myDone}/${myHabits.length}</span>
                <span class="us-habit-pct">${myPct}%</span>
              </div>
              <div class="us-progress-track">
                <div class="progress-fill" style="width:${myPct}%;"></div>
              </div>
            </div>
          </div>

          <!-- Partner Column -->
          <div class="us-col">
            <div class="us-person-head">
              <span class="us-dot partner"></span>
              <span class="us-person-name">${escapeHtml(partnerName)}</span>
            </div>

            <div class="us-mood-block">
              <span class="us-mood-emoji">${partnerEmo ? partnerEmo.emoji : "—"}</span>
              <div style="min-width:0;">
                <div class="us-mood-score">
                  ${partnerMood ? `${partnerMood.score}<span class="us-mood-denom">/10</span>` : "—"}
                </div>
                <div class="us-mood-caption">${partnerEmo ? escapeHtml(partnerEmo.short) : "Not logged"}</div>
              </div>
            </div>

            <div class="us-habit-block">
              <span class="metric-label">Habits</span>
              <div class="us-habit-head">
                <span class="us-habit-count">${partnerDone}/${partnerHabits.length}</span>
                <span class="us-habit-pct">${partnerPct}%</span>
              </div>
              <div class="us-progress-track">
                <div class="progress-fill partner" style="width:${partnerPct}%;"></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- SECTION 2: DUAL-LINE MOOD TREND CHART -->
    <section class="reveal reveal-2">
      <div class="section-head">
        <span class="kicker">Shared Mood Trend</span>
        <div class="range-tabs" role="tablist" aria-label="Dual mood chart range">
          ${["7", "14", "30"].map((r) => `
            <button class="range-tab ${activeRange === r ? "active" : ""}" data-us-range="${r}" type="button">${r}D</button>
          `).join("")}
        </div>
      </div>
      <div id="usChartInspect" class="us-chart-inspect"></div>
      <div id="usChartBox" class="card"></div>
    </section>

    <!-- SECTION 3: PARTNER'S HABITS (READ-ONLY) -->
    <section class="reveal reveal-3">
      <div class="section-head">
        <span class="kicker">${escapeHtml(partnerName)}&rsquo;s Habits &middot; ${escapeHtml(formatShortDate(date))}</span>
        <span class="kicker">${partnerDone}/${partnerHabits.length} Done</span>
      </div>

      ${partnerHabits.length ? `
        <div class="us-habit-list" aria-label="${escapeHtml(partnerName)}'s habits (read-only)">
          ${partnerHabits.map((h) => {
            const done = isPartnerHabitDone(date, h.id);
            const streak = getPartnerHabitStreak(h.id);
            return `
              <div class="us-habit-row ${done ? "done" : ""}" aria-label="${escapeHtml(h.name)}: ${done ? "Completed" : "Not completed"}, ${streak} day streak">
                <div class="us-habit-left">
                  <span class="us-readonly-indicator" aria-hidden="true">✓</span>
                  <span class="us-habit-title">
                    <span>${escapeHtml(h.emoji || "✨")}</span>
                    <span class="us-habit-title-text">${escapeHtml(h.name)}</span>
                  </span>
                </div>
                <span class="us-streak-badge ${streak >= 3 ? "hot" : ""}">🔥 ${streak}d</span>
              </div>
            `;
          }).join("")}
        </div>
      ` : `
        <div class="card empty-box" style="padding:20px 14px;">
          <p style="margin:0;">${escapeHtml(partnerName)} has no active habits shared yet.</p>
        </div>
      `}
    </section>

    <!-- SECTION 4: 7-DAY CONSISTENCY COMPARISON -->
    <section class="reveal reveal-4">
      <div class="section-head">
        <span class="kicker">7-Day Consistency</span>
        <span class="kicker">Telemetry</span>
      </div>

      <div class="us-telemetry-grid">
        <div class="us-tel-col">
          <div class="us-person-head">
            <span class="us-dot"></span>
            <span class="us-person-name">${escapeHtml(primaryName)}</span>
          </div>
          <div class="us-tel-stats">
            <div>
              <span class="metric-label">Avg Mood</span>
              <div class="us-tel-val primary">${myAvg7}</div>
              <span class="metric-sub">out of 10</span>
            </div>
            <div>
              <span class="metric-label">Habits</span>
              <div class="us-tel-val">${myRate7}%</div>
              <span class="metric-sub">7D rate</span>
            </div>
          </div>
        </div>

        <div class="us-tel-col">
          <div class="us-person-head">
            <span class="us-dot partner"></span>
            <span class="us-person-name">${escapeHtml(partnerName)}</span>
          </div>
          <div class="us-tel-stats">
            <div>
              <span class="metric-label">Avg Mood</span>
              <div class="us-tel-val partner">${partnerAvg7}</div>
              <span class="metric-sub">out of 10</span>
            </div>
            <div>
              <span class="metric-label">Habits</span>
              <div class="us-tel-val">${partnerRate7}%</div>
              <span class="metric-sub">7D rate</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  `;

  root.querySelectorAll("[data-us-range]").forEach((tab) => {
    tab.addEventListener("click", () => {
      state.usChartRange = tab.dataset.usRange;
      rerender();
    });
  });

  renderDualMoodChart(
    root.querySelector("#usChartBox"),
    root.querySelector("#usChartInspect"),
    primaryName,
    partnerName,
    activeRange
  );
}
