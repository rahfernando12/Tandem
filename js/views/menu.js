import { NAV_MODULES } from "../config.js";
import {
  state,
  persistState,
  loadSampleData,
  getDisplayNames,
  clearSessionForSignOut,
  escapeHtml
} from "../state.js";
import { syncAllFromBackend } from "../api.js";

export function openMenuSheet({ openSheet, closeSheet, navigate, rerender }) {
  const renderDrawer = () => {
    const { me } = getDisplayNames();
    const rows = state.navOrder.map((id, idx) => {
      const mod = NAV_MODULES[id];
      const isPinned = idx < 4;
      return `
        <div class="reorder-row">
          <div class="reorder-left" data-go="${id}">
            <span>${mod.label}</span>
            <span class="pin-badge ${isPinned ? "" : "overflow"}">${isPinned ? "Nav Bar" : "Menu"}</span>
          </div>
          <div class="move-btns">
            <button class="move-btn" data-dir="-1" data-idx="${idx}" type="button" ${idx === 0 ? "disabled" : ""} aria-label="Move up">&uarr;</button>
            <button class="move-btn" data-dir="1" data-idx="${idx}" type="button" ${idx === state.navOrder.length - 1 ? "disabled" : ""} aria-label="Move down">&darr;</button>
          </div>
        </div>
      `;
    }).join("");

    openSheet(`
      <div class="sheet-handle"></div>
      <div class="sheet-head">
        <h2>Menu &amp; Navigation</h2>
        <button class="close-btn" id="closeMenu" type="button" aria-label="Close">&times;</button>
      </div>

      <div class="profile-badge-bar">
        <div class="profile-badge-text">
          <span class="kicker">Signed in as</span>
          <strong>${escapeHtml(me.emoji)} ${escapeHtml(me.name)}</strong>
        </div>
        <button id="signOutBtn" class="ghost-btn" type="button">Switch Profile / Sign Out</button>
      </div>

      <p class="helper-text">Tap any section to open it, or use the arrows to choose which <strong>top 4</strong> appear on your bottom nav bar.</p>

      <div class="reorder-list">${rows}</div>

      <div class="section-head" style="margin: 8px 0 0;">
        <span class="kicker">Google Sheets Backend</span>
      </div>
      <input id="sheetUrlInput" class="text-input" type="url" placeholder="https://script.google.com/macros/s/.../exec" value="${escapeHtml(state.scriptUrl)}">
      <input id="userTokenInput" class="text-input" type="password" placeholder="Profile PIN / Token" value="${escapeHtml(state.userToken)}">
      <button id="saveSyncBtn" class="cta-btn accent full-width" type="button">Save &amp; Sync Sheet</button>

      <div class="form-row" style="margin-top: 4px;">
        <button id="loadDemoBtn" class="ghost-btn" style="flex:1;" type="button">Load Sample Data</button>
        <button id="exportJsonBtn" class="ghost-btn" style="flex:1;" type="button">Export Backup</button>
      </div>
    `);

    const panel = document.getElementById("sheetPanel");
    panel.querySelector("#closeMenu").addEventListener("click", closeSheet);

    panel.querySelector("#signOutBtn").addEventListener("click", () => {
      clearSessionForSignOut();
      closeSheet();
      rerender();
    });

    panel.querySelectorAll("[data-go]").forEach((el) => {
      el.addEventListener("click", () => {
        closeSheet();
        navigate(el.dataset.go);
      });
    });

    panel.querySelectorAll(".move-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.idx);
        const dir = Number(btn.dataset.dir);
        const target = idx + dir;
        if (target < 0 || target >= state.navOrder.length) return;
        const copy = [...state.navOrder];
        [copy[idx], copy[target]] = [copy[target], copy[idx]];
        state.navOrder = copy;
        persistState();
        rerender();
        renderDrawer();
      });
    });

    panel.querySelector("#saveSyncBtn").addEventListener("click", async () => {
      state.scriptUrl = panel.querySelector("#sheetUrlInput").value.trim();
      state.userToken = panel.querySelector("#userTokenInput").value.trim();
      persistState();
      closeSheet();
      await syncAllFromBackend();
      rerender();
    });

    panel.querySelector("#loadDemoBtn").addEventListener("click", () => {
      loadSampleData();
      closeSheet();
      rerender();
    });

    panel.querySelector("#exportJsonBtn").addEventListener("click", () => {
      const blob = new Blob([JSON.stringify({
        exportedAt: new Date().toISOString(),
        moods: state.moods,
        habits: state.habits,
        habitLogs: state.habitLogs
      }, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `tandem-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
    });
  };

  renderDrawer();
}
