import { NAV_MODULES } from "./config.js";
import { state, todayISO, addDays, formatShortDate } from "./state.js";
import { bindApiCallbacks, syncAllFromBackend } from "./api.js";
import { renderTodayView } from "./views/today.js";
import { renderHabitsView } from "./views/habits.js";
import { renderMoodView } from "./views/mood.js";
import { renderUsView } from "./views/us.js";
import { renderStubView } from "./views/stubs.js";
import { openMenuSheet } from "./views/menu.js";

const ICONS = {
  sun:      '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
  check:    '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M8 12l3 3 5-6"/>',
  heart:    '<path d="M12 21s-7-4.35-9.5-8.5C.6 9.3 2.4 5 6.5 5c2.2 0 3.7 1.2 4.5 2.4C11.8 6.2 13.3 5 15.5 5 19.6 5 21.4 9.3 19.5 12.5 17 16.65 12 21 12 21z"/>',
  dumbbell: '<path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11"/>',
  users:    '<circle cx="9" cy="8" r="3.5"/><path d="M2 19c0-3 3-5 7-5s7 2 7 5"/><circle cx="17" cy="9" r="2.5"/><path d="M17 14c2.8 0 5 1.5 5 4"/>',
  spark:    '<path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z"/>',
  menu:     '<path d="M4 7h16M4 12h16M4 17h16"/>'
};

const el = {
  zoneTag: document.getElementById("zoneTag"),
  prevDayBtn: document.getElementById("prevDayBtn"),
  nextDayBtn: document.getElementById("nextDayBtn"),
  dateLabelBtn: document.getElementById("dateLabelBtn"),
  syncBtn: document.getElementById("syncBtn"),
  statusDot: document.getElementById("statusDot"),
  statusLabel: document.getElementById("statusLabel"),
  errorBanner: document.getElementById("errorBanner"),
  errorText: document.getElementById("errorText"),
  retryBtn: document.getElementById("retryBtn"),
  viewRoot: document.getElementById("viewRoot"),
  bottomNav: document.getElementById("bottomNav"),
  sheetBackdrop: document.getElementById("sheetBackdrop"),
  sheetPanel: document.getElementById("sheetPanel")
};

function openSheet(html) {
  el.sheetPanel.innerHTML = html;
  el.sheetBackdrop.classList.add("open");
  el.sheetBackdrop.setAttribute("aria-hidden", "false");
}

function closeSheet() {
  el.sheetBackdrop.classList.remove("open");
  el.sheetBackdrop.setAttribute("aria-hidden", "true");
}

el.sheetBackdrop.addEventListener("click", (e) => {
  if (e.target === el.sheetBackdrop) closeSheet();
});

function navigate(tabId) {
  state.activeTab = tabId;
  window.scrollTo({ top: 0, behavior: "instant" });
  renderAll();
}

function renderNav() {
  const pinned = state.navOrder.slice(0, 4);
  const items = pinned.map((id) => {
    const mod = NAV_MODULES[id];
    const active = state.activeTab === id;
    return `
      <button class="nav-item ${active ? "active" : ""}" data-tab="${id}" type="button">
        <svg viewBox="0 0 24 24">${ICONS[mod.icon]}</svg>
        <span>${mod.label}</span>
      </button>
    `;
  }).join("");

  const inOverflow = !pinned.includes(state.activeTab);
  el.bottomNav.innerHTML = `
    <div class="nav-inner">
      ${items}
      <button class="nav-item ${inOverflow ? "active" : ""}" id="hamburgerBtn" type="button" aria-label="Open menu and reorder navigation">
        <svg viewBox="0 0 24 24">${ICONS.menu}</svg>
        <span>Menu</span>
      </button>
    </div>
  `;

  el.bottomNav.querySelectorAll("[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => navigate(btn.dataset.tab));
  });

  el.bottomNav.querySelector("#hamburgerBtn").addEventListener("click", () => {
    openMenuSheet({ openSheet, closeSheet, navigate, rerender: renderAll });
  });
}

function renderAll() {
  const mod = NAV_MODULES[state.activeTab] || NAV_MODULES.today;
  el.zoneTag.textContent = mod.tag;
  el.dateLabelBtn.textContent = formatShortDate(state.selectedDate);
  renderNav();

  const ctx = { navigate, rerender: renderAll, openSheet, closeSheet };
  if (state.activeTab === "today") renderTodayView(el.viewRoot, ctx);
  else if (state.activeTab === "habits") renderHabitsView(el.viewRoot, ctx);
  else if (state.activeTab === "mood") renderMoodView(el.viewRoot, ctx);
  else if (state.activeTab === "us") renderUsView(el.viewRoot, ctx);
  else renderStubView(el.viewRoot, state.activeTab);
}

el.prevDayBtn.addEventListener("click", () => {
  state.selectedDate = addDays(state.selectedDate, -1);
  renderAll();
});

el.nextDayBtn.addEventListener("click", () => {
  state.selectedDate = addDays(state.selectedDate, 1);
  renderAll();
});

el.dateLabelBtn.addEventListener("click", () => {
  state.selectedDate = todayISO();
  renderAll();
});

el.syncBtn.addEventListener("click", () => {
  openMenuSheet({ openSheet, closeSheet, navigate, rerender: renderAll });
});

el.retryBtn.addEventListener("click", () => syncAllFromBackend().then(renderAll));

bindApiCallbacks(
  (statusClass, label) => {
    el.statusDot.className = "status-dot " + statusClass;
    el.statusLabel.textContent = label;
  },
  (errMsg) => {
    if (errMsg) {
      el.errorText.textContent = errMsg;
      el.errorBanner.classList.add("visible");
    } else {
      el.errorBanner.classList.remove("visible");
    }
  }
);

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}

let lastAutoSyncAt = 0;
const AUTO_SYNC_DEBOUNCE_MS = 15000;

function triggerAutoSync(force = false) {
  if (!state.scriptUrl) return;
  const now = Date.now();
  if (!force && now - lastAutoSyncAt < AUTO_SYNC_DEBOUNCE_MS) return;
  lastAutoSyncAt = now;
  syncAllFromBackend().then(renderAll);
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    triggerAutoSync();
  }
});

window.addEventListener("online", () => {
  triggerAutoSync(true);
});

window.addEventListener("pageshow", (e) => {
  if (e.persisted) {
    triggerAutoSync();
  }
});

renderAll();
triggerAutoSync(true);
