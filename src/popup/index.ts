import { loadSettings, saveSettings } from "../shared/settings";
import type { ExtensionSettings, TabSide } from "../shared/types";

const BOOLEAN_KEYS: Array<keyof Omit<ExtensionSettings, "tabSide">> = [
  "hideActionBar",
  "hideSocialContext",
  "hideAuthorTools",
  "hideSocialCounts",
  "hideHeaderControls",
  "expandSeeMore",
  "roundedCorners",
];

function showStatus(text: string): void {
  const el = document.getElementById("status");
  if (!el) return;
  el.textContent = text;
  window.setTimeout(() => {
    if (el.textContent === text) {
      el.textContent = "Saved automatically";
    }
  }, 1400);
}

async function initPopup(): Promise<void> {
  const settings = await loadSettings();

  for (const key of BOOLEAN_KEYS) {
    const input = document.getElementById(key) as HTMLInputElement | null;
    if (!input) continue;
    input.checked = settings[key];
    input.addEventListener("change", () => {
      void saveSettings({ [key]: input.checked }).then(() => showStatus("Saved"));
    });
  }

  const radios = Array.from(document.querySelectorAll<HTMLInputElement>('input[name="tabSide"]'));
  for (const radio of radios) {
    radio.checked = radio.value === settings.tabSide;
    radio.addEventListener("change", () => {
      if (!radio.checked) return;
      const tabSide: TabSide = radio.value === "left" ? "left" : "right";
      void saveSettings({ tabSide }).then(() => showStatus("Saved"));
    });
  }
}

document.addEventListener("DOMContentLoaded", () => {
  void initPopup();
});
