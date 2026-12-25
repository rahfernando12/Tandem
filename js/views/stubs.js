import { getDisplayNames, escapeHtml } from "../state.js";

export function renderStubView(root, tabId) {
  const { me, partner } = getDisplayNames();
  const copy = {
    us: {
      kicker: "Partner Ledger",
      title: "Us — Partner Ledger",
      emoji: "🤝",
      desc: `Side-by-side daily mood comparison (scores only—private thoughts stay private), shared habit streaks, and activity highlights for ${escapeHtml(me.name)} and ${escapeHtml(partner.name)}.`
    },
    gym: {
      kicker: "Phase 3 · Planned",
      title: "Gym, Cardio & Sports",
      emoji: "🏋️",
      desc: "Log strength sets & reps backed by an 800+ exercise muscle database, track progressive overload over time, and record cardio or sport sessions."
    },
    coach: {
      kicker: "Phase 4 · Planned",
      title: "AI Coach Playbook",
      emoji: "✨",
      desc: "Powered by Gemini via your Google Apps Script backend. Spots what habits and workouts lift low-mood days and suggests the next gym session."
    }
  }[tabId];

  root.innerHTML = `
    <section class="reveal">
      <div class="card empty-box" style="padding: 40px 22px;">
        <div style="font-size: 42px; margin-bottom: 10px;">${copy.emoji}</div>
        <span class="kicker">${copy.kicker}</span>
        <h2 class="page-title" style="margin: 6px 0 12px;">${copy.title}</h2>
        <p style="margin: 0; font-size: 14px; color: var(--text-muted);">${copy.desc}</p>
      </div>
    </section>
  `;
}
