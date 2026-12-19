import { EMOTIONS, FEELING_TAGS } from "../config.js";
import { state, getMoodForDate, persistState, escapeHtml } from "../state.js";
import { postAction } from "../api.js";
import { renderTrendChart, openCommentsPopup } from "./today.js";

export function renderMoodView(root, { rerender, openSheet, closeSheet, navigate }) {
  const date = state.selectedDate;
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
  `;

  const saveBtn = root.querySelector("#saveMoodBtn");
  const statusEl = root.querySelector("#moodSaveStatus");
  const noteInput = root.querySelector("#moodNoteInput");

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
}
