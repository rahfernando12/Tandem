import { NAV_MODULES, PROFILES } from "./config.js";
import { state, todayISO, addDays, formatShortDate, persistState, escapeHtml } from "./state.js";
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

function renderSignInGate() {
  document.body.classList.add("signed-out");
  el.errorBanner.classList.remove("visible");

  let selectedProfileId = PROFILES[0].id;
  let showUrlField = !state.scriptUrl;

  el.viewRoot.innerHTML = `
    <section class="signin-shell reveal">
      <div class="signin-header">
        <span class="kicker">Daily Ledger</span>
        <h1 class="signin-wordmark">Tandem</h1>
        <p class="signin-subtitle">Select your profile &amp; enter your PIN (one-time setup on this device)</p>
      </div>

      <div class="signin-profiles" role="radiogroup" aria-label="Select profile">
        ${PROFILES.map((p, idx) => `
          <button
            class="card signin-profile-card ${idx === 0 ? "selected" : ""}"
            data-profile-id="${escapeHtml(p.id)}"
            type="button"
            role="radio"
            aria-checked="${idx === 0 ? "true" : "false"}">
            <span class="signin-profile-emoji">${escapeHtml(p.emoji)}</span>
            <span class="signin-profile-name">${escapeHtml(p.name)}</span>
          </button>
        `).join("")}
      </div>

      <div class="card signin-pin-card">
        <div class="section-head" style="margin-bottom: 8px;">
          <span class="kicker">Profile PIN</span>
          <span class="kicker" id="pinCountLabel">0 chars</span>
        </div>

        <input
          id="signInPinInput"
          class="text-input signin-pin-input"
          type="password"
          autocomplete="off"
          placeholder="Enter PIN or passphrase"
          aria-label="Profile PIN or passphrase">

        <div class="pin-keypad" role="group" aria-label="Numeric PIN keypad">
          ${["1", "2", "3", "4", "5", "6", "7", "8", "9", "CLR", "0", "⌫"].map((key) => `
            <button
              class="pin-key ${key === "CLR" || key === "⌫" ? "pin-key-util" : ""}"
              data-pin-key="${key}"
              type="button">${key}</button>
          `).join("")}
        </div>
      </div>

      <div id="signInUrlWrap" class="card signin-url-card" style="${showUrlField ? "" : "display:none;"}">
        <div class="section-head" style="margin-bottom: 6px;">
          <span class="kicker">Google Sheets /exec URL</span>
        </div>
        <input
          id="signInUrlInput"
          class="text-input"
          type="url"
          placeholder="https://script.google.com/macros/s/.../exec"
          value="${escapeHtml(state.scriptUrl)}">
      </div>

      ${!showUrlField ? `
        <div class="signin-url-toggle-row">
          <button id="toggleUrlConfigBtn" class="link-btn" type="button">Configure Sheet URL</button>
        </div>
      ` : ""}

      <div id="signInError" class="signin-error" role="alert" style="display:none;"></div>

      <button id="signInSubmitBtn" class="cta-btn accent full-width" type="button">Sign In &amp; Sync</button>
    </section>
  `;

  const pinInput = el.viewRoot.querySelector("#signInPinInput");
  const pinCountLabel = el.viewRoot.querySelector("#pinCountLabel");
  const urlWrap = el.viewRoot.querySelector("#signInUrlWrap");
  const urlInput = el.viewRoot.querySelector("#signInUrlInput");
  const toggleUrlBtn = el.viewRoot.querySelector("#toggleUrlConfigBtn");
  const errorBox = el.viewRoot.querySelector("#signInError");
  const submitBtn = el.viewRoot.querySelector("#signInSubmitBtn");

  const updatePinMeta = () => {
    const len = pinInput.value.length;
    pinCountLabel.textContent = len === 1 ? "1 char" : `${len} chars`;
  };

  const showError = (msg) => {
    if (!msg) {
      errorBox.style.display = "none";
      errorBox.textContent = "";
    } else {
      errorBox.textContent = msg;
      errorBox.style.display = "block";
    }
  };

  el.viewRoot.querySelectorAll(".signin-profile-card").forEach((card) => {
    card.addEventListener("click", () => {
      selectedProfileId = card.dataset.profileId;
      el.viewRoot.querySelectorAll(".signin-profile-card").forEach((c) => {
        const active = c.dataset.profileId === selectedProfileId;
        c.classList.toggle("selected", active);
        c.setAttribute("aria-checked", String(active));
      });
      showError(null);
    });
  });

  pinInput.addEventListener("input", () => {
    updatePinMeta();
    showError(null);
  });

  el.viewRoot.querySelectorAll("[data-pin-key]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.pinKey;
      if (key === "CLR") {
        pinInput.value = "";
      } else if (key === "⌫") {
        pinInput.value = pinInput.value.slice(0, -1);
      } else {
        pinInput.value += key;
      }
      updatePinMeta();
      showError(null);
    });
  });

  if (toggleUrlBtn) {
    toggleUrlBtn.addEventListener("click", () => {
      showUrlField = !showUrlField;
      urlWrap.style.display = showUrlField ? "" : "none";
      toggleUrlBtn.textContent = showUrlField ? "Hide Sheet URL" : "Configure Sheet URL";
    });
  }

  const handleSignIn = async () => {
    const pin = pinInput.value.trim();
    const enteredUrl = (urlInput ? urlInput.value.trim() : "") || state.scriptUrl;
    const selectedProfile = PROFILES.find((p) => p.id === selectedProfileId) || PROFILES[0];

    if (!pin) {
      showError("Please enter your PIN to sign in.");
      pinInput.focus();
      return;
    }

    if (!enteredUrl || !enteredUrl.startsWith("https://")) {
      showUrlField = true;
      urlWrap.style.display = "";
      if (toggleUrlBtn) toggleUrlBtn.textContent = "Hide Sheet URL";
      showError("Please enter a valid Google Sheets /exec URL.");
      urlInput?.focus();
      return;
    }

    const prevToken = state.userToken;
    const prevUrl = state.scriptUrl;
    state.userToken = pin;
    state.scriptUrl = enteredUrl;

    submitBtn.disabled = true;
    submitBtn.textContent = "Verifying...";
    showError(null);

    const ok = await syncAllFromBackend({
      suppressBanner: true,
      expectedUserId: selectedProfile.userId
    });

    if (!ok) {
      state.userToken = prevToken;
      state.scriptUrl = enteredUrl || prevUrl;
      submitBtn.disabled = false;
      submitBtn.textContent = "Sign In & Sync";
      showError(state.lastSyncError || "Could not verify PIN. Please try again.");
      return;
    }

    state.signedInProfileId = selectedProfile.id;
    persistState();
    document.body.classList.remove("signed-out");
    lastAutoSyncAt = Date.now();
    renderAll();
  };

  submitBtn.addEventListener("click", handleSignIn);
  pinInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") handleSignIn();
  });
  urlInput?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") handleSignIn();
  });
}

function renderAll() {
  if (!state.signedInProfileId) {
    renderSignInGate();
    return;
  }

  document.body.classList.remove("signed-out");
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
  state.moodCalMonthOffset = 0;
  state.habitCalMonthOffset = 0;
  renderAll();
});

el.nextDayBtn.addEventListener("click", () => {
  state.selectedDate = addDays(state.selectedDate, 1);
  state.moodCalMonthOffset = 0;
  state.habitCalMonthOffset = 0;
  renderAll();
});

el.dateLabelBtn.addEventListener("click", () => {
  state.selectedDate = todayISO();
  state.moodCalMonthOffset = 0;
  state.habitCalMonthOffset = 0;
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
    if (errMsg && state.signedInProfileId) {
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
  if (!state.signedInProfileId || !state.scriptUrl) return;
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
