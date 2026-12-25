import { getEmotionByScore, PROFILES } from "../config.js";
import {
  state,
  todayISO,
  addDays,
  normalizeDateStr,
  formatShortDate,
  formatAxisDate,
  formatTooltipDate,
  getDisplayNames,
  getActiveHabits,
  isHabitDone,
  getHabitStreak,
  getMoodForDate,
  getOverallHabitCompletion,
  getPartnerActiveHabits,
  isPartnerHabitDone,
  getPartnerMoodForDate,
  getPartnerHabitStreak,
  getPartnerOverallHabitCompletion,
  getSynchronizedStreak,
  escapeHtml
} from "../state.js";
import {
  positionChartTooltip,
  registerTooltipDismiss,
  clearTooltipDismiss
} from "./today.js";

function compute7DayAvgMood(moods, endDate = todayISO()) {
  if (!Array.isArray(moods) || !moods.length) return "—";
  const end = normalizeDateStr(endDate) || todayISO();
  const start = addDays(end, -6);
  const byDate = new Map();
  for (const m of moods) {
    const d = normalizeDateStr(m && m.date);
    const s = Number(m && m.score);
    if (!d || isNaN(s) || s < 1 || s > 10) continue;
    if (d >= start && d <= end) byDate.set(d, s);
  }
  const scores = Array.from(byDate.values());
  if (!scores.length) return "—";
  const avg = scores.reduce((sum, s) => sum + s, 0) / scores.length;
  return avg.toFixed(1);
}

function build7DayMiniDots(dates, isDoneFn) {
  let hits = 0;
  const dots = dates.map((d) => {
    const ok = Boolean(isDoneFn(d));
    if (ok) hits++;
    return `<span class="us-mini-dot ${ok ? "done" : ""}" title="${escapeHtml(d)}: ${ok ? "Done" : "Missed"}"></span>`;
  }).join("");
  return {
    hits,
    html: `<span class="us-mini-strip" aria-label="${hits} of ${dates.length} days completed">${dots}</span>`
  };
}

function renderHabitBreakdownSection(me, partner, myHabits, partnerHabits, date) {
  const last7 = [];
  for (let i = 6; i >= 0; i--) {
    last7.push(addDays(date, -i));
  }

  const normKey = (name) => String(name || "").trim().toLowerCase();
  const partnerByKey = new Map();
  for (const ph of partnerHabits) {
    const k = normKey(ph.name);
    if (k && !partnerByKey.has(k)) {
      partnerByKey.set(k, ph);
    }
  }

  const sharedPairs = [];
  const matchedPartnerIds = new Set();
  const myOnlyHabits = [];

  for (const mh of myHabits) {
    const k = normKey(mh.name);
    const match = k ? partnerByKey.get(k) : null;
    if (match && !matchedPartnerIds.has(match.id)) {
      matchedPartnerIds.add(match.id);
      sharedPairs.push({
        emoji: mh.emoji || match.emoji || "✨",
        name: mh.name,
        myHabit: mh,
        partnerHabit: match
      });
    } else {
      myOnlyHabits.push(mh);
    }
  }

  const partnerOnlyHabits = partnerHabits.filter((ph) => !matchedPartnerIds.has(ph.id));

  const sharedCardHtml = sharedPairs.length ? `
    <div class="card us-breakdown-card">
      <div class="us-breakdown-head">
        <span class="kicker">Shared Habits</span>
        <span class="kicker">${sharedPairs.length} Matched</span>
      </div>
      <div class="us-breakdown-list">
        ${sharedPairs.map((pair) => {
          const myDone = isHabitDone(date, pair.myHabit.id);
          const myStreak = getHabitStreak(pair.myHabit.id, date);
          const myMini = build7DayMiniDots(last7, (d) => isHabitDone(d, pair.myHabit.id));

          const pDone = isPartnerHabitDone(date, pair.partnerHabit.id);
          const pStreak = getPartnerHabitStreak(pair.partnerHabit.id, date);
          const pMini = build7DayMiniDots(last7, (d) => isPartnerHabitDone(d, pair.partnerHabit.id));

          return `
            <div class="us-shared-row">
              <div class="us-shared-title">
                <span>${escapeHtml(pair.emoji)}</span>
                <span class="us-habit-title-text">${escapeHtml(pair.name)}</span>
              </div>
              <div class="us-shared-cols">
                <div class="us-shared-cell">
                  <div class="us-shared-cell-top">
                    <span class="us-shared-who">${escapeHtml(me.emoji)} ${escapeHtml(me.name)}</span>
                    <span class="us-status-pill ${myDone ? "done" : ""}">${myDone ? "✓ Done" : "○ Pending"}</span>
                  </div>
                  <div class="us-shared-cell-bot">
                    <span class="us-mini-wrap">${myMini.html}<span class="us-mini-rate">${myMini.hits}/7</span></span>
                    <span class="us-streak-badge ${myStreak >= 3 ? "hot" : ""}">🔥 ${myStreak}d</span>
                  </div>
                </div>
                <div class="us-shared-cell">
                  <div class="us-shared-cell-top">
                    <span class="us-shared-who">${escapeHtml(partner.emoji)} ${escapeHtml(partner.name)}</span>
                    <span class="us-status-pill ${pDone ? "done" : ""}">${pDone ? "✓ Done" : "○ Pending"}</span>
                  </div>
                  <div class="us-shared-cell-bot">
                    <span class="us-mini-wrap">${pMini.html}<span class="us-mini-rate">${pMini.hits}/7</span></span>
                    <span class="us-streak-badge ${pStreak >= 3 ? "hot" : ""}">🔥 ${pStreak}d</span>
                  </div>
                </div>
              </div>
            </div>
          `;
        }).join("")}
      </div>
    </div>
  ` : "";

  const renderPersonCard = (person, dotClass, habits, isDoneFn, getStreakFn, isIndividualLabel) => {
    const doneCount = habits.filter((h) => isDoneFn(date, h.id)).length;
    const titleLabel = isIndividualLabel
      ? `${person.emoji} ${person.name} · Individual Habits`
      : `${person.emoji} ${person.name}’s Habits`;

    return `
      <div class="card us-breakdown-card">
        <div class="us-breakdown-head">
          <span class="us-person-head">
            <span class="us-dot ${dotClass}"></span>
            <span class="us-person-name">${escapeHtml(titleLabel)}</span>
          </span>
          <span class="kicker">${doneCount}/${habits.length} Done</span>
        </div>
        ${habits.length ? `
          <div class="us-breakdown-list" aria-label="${escapeHtml(person.name)}'s habits (read-only)">
            ${habits.map((h) => {
              const done = isDoneFn(date, h.id);
              const streak = getStreakFn(h.id, date);
              const mini = build7DayMiniDots(last7, (d) => isDoneFn(d, h.id));
              return `
                <div class="us-indiv-row ${done ? "done" : ""}" aria-label="${escapeHtml(h.name)}: ${done ? "Done" : "Pending"}, ${streak} day streak, ${mini.hits} of 7 days">
                  <div class="us-indiv-top">
                    <span class="us-habit-title">
                      <span>${escapeHtml(h.emoji || "✨")}</span>
                      <span class="us-habit-title-text">${escapeHtml(h.name)}</span>
                    </span>
                    <span class="us-status-pill ${done ? "done" : ""}">${done ? "✓ Done" : "○ Pending"}</span>
                  </div>
                  <div class="us-indiv-bottom">
                    <span class="us-mini-wrap">
                      ${mini.html}
                      <span class="us-mini-rate">${mini.hits}/7</span>
                    </span>
                    <span class="us-streak-badge ${streak >= 3 ? "hot" : ""}">🔥 ${streak}d</span>
                  </div>
                </div>
              `;
            }).join("")}
          </div>
        ` : `
          <div class="empty-box" style="padding:14px 10px;">
            <p style="margin:0;font-size:12px;">No ${isIndividualLabel ? "other individual " : ""}active habits.</p>
          </div>
        `}
      </div>
    `;
  };

  const hasShared = sharedPairs.length > 0;
  const showMyCard = !hasShared || myOnlyHabits.length > 0;
  const showPartnerCard = !hasShared || partnerOnlyHabits.length > 0;

  return `
    <section class="reveal reveal-3">
      <div class="section-head">
        <span class="kicker">Habit-by-Habit &middot; ${escapeHtml(formatShortDate(date))}</span>
        <span class="kicker">7D Dots &middot; Read-Only</span>
      </div>
      <div class="us-breakdown-stack">
        ${sharedCardHtml}
        ${showMyCard ? renderPersonCard(me, "", myOnlyHabits, isHabitDone, getHabitStreak, hasShared) : ""}
        ${showPartnerCard ? renderPersonCard(partner, "partner", partnerOnlyHabits, isPartnerHabitDone, getPartnerHabitStreak, hasShared) : ""}
      </div>
    </section>
  `;
}

function renderDualMoodChart(container, inspectEl, me, partner, rangeDays) {
  const days = Number(rangeDays) || 7;
  const today = todayISO();
  const selected = normalizeDateStr(state.selectedDate) || today;
  const recentWindowStart = addDays(today, -(days - 1));
  // End on todayISO() if newer and selectedDate is inside the recent window;
  // if user stepped back earlier than the recent window, honor selectedDate.
  const endDate = selected < recentWindowStart ? selected : (selected > today ? selected : today);

  const dates = [];
  for (let i = days - 1; i >= 0; i--) {
    dates.push(addDays(endDate, -i));
  }

  const primaryMap = new Map();
  for (const m of state.moods || []) {
    const d = normalizeDateStr(m && m.date);
    const s = Number(m && m.score);
    if (d && !isNaN(s) && s >= 1 && s <= 10) primaryMap.set(d, s);
  }

  const partnerMap = new Map();
  for (const m of state.partner?.moods || []) {
    const d = normalizeDateStr(m && m.date);
    const s = Number(m && m.score);
    if (d && !isNaN(s) && s >= 1 && s <= 10) partnerMap.set(d, s);
  }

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
        <span class="us-dot"></span>
        <span>${escapeHtml(me.emoji)} ${escapeHtml(me.name)}</span>
      </span>
      <span class="us-legend-item">
        <span class="us-dot partner"></span>
        <span>${escapeHtml(partner.emoji)} ${escapeHtml(partner.name)}</span>
      </span>
    </div>
    <div class="chart-wrap">
      <div class="chart-tooltip" role="tooltip" aria-hidden="true"></div>
      <svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Dual-line mood trend chart">
        ${grid}
        <line id="usGuideLine" class="chart-guide" x1="${xFor(dates.length - 1).toFixed(1)}" y1="${padT}" x2="${xFor(dates.length - 1).toFixed(1)}" y2="${padT + plotH}" opacity="0.7" />
        ${partnerLine}
        ${primaryLine}
        ${partnerNodes}
        ${primaryNodes}
        ${hitColumns}
        <text x="${padL}" y="${H - 4}" font-family="JetBrains Mono" font-size="10" fill="#666258">${formatAxisDate(dates[0])}</text>
        ${dates.length > 4 ? `<text x="${xFor(midIdx).toFixed(1)}" y="${H - 4}" text-anchor="middle" font-family="JetBrains Mono" font-size="10" fill="#666258">${formatAxisDate(dates[midIdx])}</text>` : ""}
        <text x="${W - padR}" y="${H - 4}" text-anchor="end" font-family="JetBrains Mono" font-size="10" fill="#666258">${formatAxisDate(dates[dates.length - 1])}</text>
      </svg>
    </div>
  `;

  const wrap = container.querySelector(".chart-wrap");
  const svg = container.querySelector(".chart-svg");
  const tooltip = container.querySelector(".chart-tooltip");
  const guideLine = container.querySelector("#usGuideLine");
  let pinned = false;

  const syncInspect = (idx) => {
    const d = dates[idx];
    const x = xFor(idx).toFixed(1);
    if (guideLine) {
      guideLine.setAttribute("x1", x);
      guideLine.setAttribute("x2", x);
      guideLine.setAttribute("opacity", "1");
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
          <span>${escapeHtml(me.name)}:</span>
          <span>${pEmo ? pEmo.emoji : ""}</span>
          <strong>${pScore != null ? `${pScore}/10` : "—"}</strong>
        </span>
        <span class="us-inspect-pill partner">
          <span class="us-dot partner"></span>
          <span>${escapeHtml(partner.name)}:</span>
          <span>${ptEmo ? ptEmo.emoji : ""}</span>
          <strong>${ptScore != null ? `${ptScore}/10` : "—"}</strong>
        </span>
      </span>
    `;
  };

  const hideTooltip = () => {
    pinned = false;
    tooltip.classList.remove("visible");
    tooltip.setAttribute("aria-hidden", "true");
    clearTooltipDismiss(wrap);
  };

  const showTooltip = (idx, pin = false) => {
    const d = dates[idx];
    if (!d) return;
    syncInspect(idx);

    const pScore = primaryMap.has(d) ? primaryMap.get(d) : null;
    const ptScore = partnerMap.has(d) ? partnerMap.get(d) : null;
    const pEmo = pScore != null ? getEmotionByScore(pScore) : null;
    const ptEmo = ptScore != null ? getEmotionByScore(ptScore) : null;

    // Privacy boundary: ONLY scores & emojis, never notes or feeling tags
    tooltip.innerHTML = `
      <div class="chart-tooltip-date" style="margin-bottom:3px;">${escapeHtml(formatTooltipDate(d))}</div>
      <div class="chart-tooltip-dual">
        <span>${escapeHtml(me.emoji)} ${escapeHtml(me.name)}: <strong>${pEmo ? pEmo.emoji + " " : ""}${pScore != null ? `${pScore}/10` : "—"}</strong></span>
        <span>${escapeHtml(partner.emoji)} ${escapeHtml(partner.name)}: <strong>${ptEmo ? ptEmo.emoji + " " : ""}${ptScore != null ? `${ptScore}/10` : "—"}</strong></span>
      </div>
    `;
    tooltip.setAttribute("aria-hidden", "false");

    const ptX = xFor(idx);
    const ys = [];
    if (pScore != null) ys.push(yFor(pScore));
    if (ptScore != null) ys.push(yFor(ptScore));
    const ptY = ys.length ? Math.min(...ys) : padT + plotH * 0.45;

    positionChartTooltip(wrap, svg, tooltip, ptX, ptY, W, H);

    if (pin) {
      pinned = true;
      registerTooltipDismiss(wrap, hideTooltip);
    }
  };

  // Default to selectedDate if within axis, otherwise latest date with data
  let defaultIdx = dates.indexOf(selected);
  if (defaultIdx === -1) {
    for (let i = dates.length - 1; i >= 0; i--) {
      if (primaryMap.has(dates[i]) || partnerMap.has(dates[i])) {
        defaultIdx = i;
        break;
      }
    }
  }
  if (defaultIdx < 0) defaultIdx = dates.length - 1;
  syncInspect(defaultIdx);

  container.querySelectorAll(".us-hit-col").forEach((col) => {
    const idx = Number(col.dataset.idx);
    col.addEventListener("mouseenter", () => showTooltip(idx, false));
    col.addEventListener("mousemove", () => showTooltip(idx, false));
    col.addEventListener("click", (e) => {
      e.stopPropagation();
      showTooltip(idx, true);
    });
    col.addEventListener("touchstart", (e) => {
      e.stopPropagation();
      showTooltip(idx, true);
    }, { passive: true });
  });

  wrap.addEventListener("mouseleave", () => {
    if (!pinned) hideTooltip();
  });
}

export function renderUsView(root, { rerender }) {
  const { me, partner } = getDisplayNames();
  const p0 = PROFILES[0];
  const p1 = PROFILES[1] || { userId: "partner", name: "Partner" };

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
            <h3 style="margin:6px 0 6px; font-family:var(--font-display); font-size:21px; font-weight:800;">Link ${escapeHtml(me.name)} &amp; ${escapeHtml(partner.name)}</h3>
            <p class="helper-text" style="font-size:13px; line-height:1.5;">
              Partner data isn&rsquo;t linked yet. Check <code class="us-code">USER_PROFILES</code> in Apps Script to share daily mood scores (never private notes or tags) and read-only habit progress.
            </p>
          </div>

          <ol class="us-setup-steps">
            <li>Open the Google Sheet &rarr; <strong>Extensions &rarr; Apps Script &rarr; Project Settings &rarr; Script Properties</strong>.</li>
            <li>Verify <code class="us-code">USER_TOKENS</code> maps each PIN to a user ID, e.g. <code class="us-code">{"pin-1":"${escapeHtml(p0.userId)}","pin-2":"${escapeHtml(p1.userId)}"}</code>.</li>
            <li>Verify <code class="us-code">USER_PROFILES</code> links both IDs via <code class="us-code">partnerId</code>, e.g. <code class="us-code">{"${escapeHtml(p0.userId)}":{"name":"${escapeHtml(p0.name)}","partnerId":"${escapeHtml(p1.userId)}"},"${escapeHtml(p1.userId)}":{"name":"${escapeHtml(p1.name)}","partnerId":"${escapeHtml(p0.userId)}"}}</code>.</li>
            <li>Open <strong>Menu &rarr; Google Sheets Backend</strong> and tap <strong>Save &amp; Sync Sheet</strong>.</li>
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

  const date = normalizeDateStr(state.selectedDate) || todayISO();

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

  // Section 4: 7-Day Comparison & Mutual Highlights (7-day window ending on normalized selectedDate)
  const myAvg7 = compute7DayAvgMood(state.moods, date);
  const partnerAvg7 = compute7DayAvgMood(state.partner.moods, date);
  const myRate7 = getOverallHabitCompletion(7, date);
  const partnerRate7 = getPartnerOverallHabitCompletion(7, date);
  const syncStreak = getSynchronizedStreak(date);

  let mutualMoodNote = "";
  if (myMood && partnerMood) {
    mutualMoodNote = `✨ Both ${escapeHtml(me.name)} &amp; ${escapeHtml(partner.name)} logged mood on ${escapeHtml(formatShortDate(date))}.`;
  } else if (myMood && !partnerMood) {
    mutualMoodNote = `${escapeHtml(me.emoji)} ${escapeHtml(me.name)} logged mood · waiting on ${escapeHtml(partner.name)} for ${escapeHtml(formatShortDate(date))}.`;
  } else if (!myMood && partnerMood) {
    mutualMoodNote = `${escapeHtml(partner.emoji)} ${escapeHtml(partner.name)} logged mood · ${escapeHtml(me.name)} hasn&rsquo;t logged ${escapeHtml(formatShortDate(date))} yet.`;
  } else {
    mutualMoodNote = `Neither has logged mood for ${escapeHtml(formatShortDate(date))} yet.`;
  }

  const activeRange = ["7", "14", "30"].includes(String(state.usChartRange)) ? String(state.usChartRange) : "7";

  root.innerHTML = `
    <!-- SECTION 1: SIDE-BY-SIDE DAILY SNAPSHOT -->
    <section class="reveal">
      <div class="section-head">
        <div>
          <span class="kicker">Daily Snapshot &middot; ${escapeHtml(formatShortDate(date))}</span>
          <h2 class="page-title">${escapeHtml(me.emoji)} ${escapeHtml(me.name)} &amp; ${escapeHtml(partner.emoji)} ${escapeHtml(partner.name)}</h2>
        </div>
        <span class="kicker">Read-Only</span>
      </div>

      <div class="us-snapshot-cards">
        <!-- Active User Card -->
        <div class="card us-person-card primary">
          <div class="us-person-head">
            <span class="us-dot"></span>
            <span class="us-person-name">${escapeHtml(me.emoji)} ${escapeHtml(me.name)}</span>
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
            <div class="us-habit-head">
              <span class="us-habit-count">${myDone}/${myHabits.length} Done</span>
              <span class="us-habit-pct">${myPct}%</span>
            </div>
            <div class="progress-track us-slim-track">
              <div class="progress-fill" style="width:${myPct}%;"></div>
            </div>
          </div>
        </div>

        <!-- Partner Card -->
        <div class="card us-person-card partner">
          <div class="us-person-head">
            <span class="us-dot partner"></span>
            <span class="us-person-name">${escapeHtml(partner.emoji)} ${escapeHtml(partner.name)}</span>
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
            <div class="us-habit-head">
              <span class="us-habit-count">${partnerDone}/${partnerHabits.length} Done</span>
              <span class="us-habit-pct">${partnerPct}%</span>
            </div>
            <div class="progress-track us-slim-track">
              <div class="progress-fill partner" style="width:${partnerPct}%;"></div>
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

    <!-- SECTION 3: HABIT-BY-HABIT BREAKDOWN (BOTH USERS, READ-ONLY) -->
    ${renderHabitBreakdownSection(me, partner, myHabits, partnerHabits, date)}

    <!-- SECTION 4: 7-DAY COMPARISON & MUTUAL HIGHLIGHTS -->
    <section class="reveal reveal-4">
      <div class="section-head">
        <span class="kicker">7-Day Comparison</span>
        <span class="kicker">Mutual Highlights</span>
      </div>

      <div class="us-telemetry-card">
        <div class="us-telemetry-grid">
          <div class="us-tel-col">
            <div class="us-person-head">
              <span class="us-dot"></span>
              <span class="us-person-name">${escapeHtml(me.emoji)} ${escapeHtml(me.name)}</span>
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
              <span class="us-person-name">${escapeHtml(partner.emoji)} ${escapeHtml(partner.name)}</span>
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

        <div class="us-mutual-footer">
          <div class="us-mutual-streak">
            <span>🤝 Synchronized streak</span>
            <strong>🔥 ${syncStreak}d together</strong>
          </div>
          <p class="us-mutual-note">${mutualMoodNote}</p>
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
    me,
    partner,
    activeRange
  );
}
