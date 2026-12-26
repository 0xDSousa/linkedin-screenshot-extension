import { DEFAULT_SETTINGS, type ExtensionSettings, type TabSide } from "./types";

function normalizeSettings(raw: Partial<ExtensionSettings> | undefined): ExtensionSettings {
  const side: TabSide = raw?.tabSide === "left" ? "left" : "right";
  return {
    hideActionBar:
      typeof raw?.hideActionBar === "boolean" ? raw.hideActionBar : DEFAULT_SETTINGS.hideActionBar,
    hideSocialContext:
      typeof raw?.hideSocialContext === "boolean"
        ? raw.hideSocialContext
        : DEFAULT_SETTINGS.hideSocialContext,
    hideAuthorTools:
      typeof raw?.hideAuthorTools === "boolean"
        ? raw.hideAuthorTools
        : DEFAULT_SETTINGS.hideAuthorTools,
    hideSocialCounts:
      typeof raw?.hideSocialCounts === "boolean"
        ? raw.hideSocialCounts
        : DEFAULT_SETTINGS.hideSocialCounts,
    hideHeaderControls:
      typeof raw?.hideHeaderControls === "boolean"
        ? raw.hideHeaderControls
        : DEFAULT_SETTINGS.hideHeaderControls,
    expandSeeMore:
      typeof raw?.expandSeeMore === "boolean" ? raw.expandSeeMore : DEFAULT_SETTINGS.expandSeeMore,
    roundedCorners:
      typeof raw?.roundedCorners === "boolean"
        ? raw.roundedCorners
        : DEFAULT_SETTINGS.roundedCorners,
    tabSide: side,
  };
}

export async function loadSettings(): Promise<ExtensionSettings> {
  if (typeof chrome === "undefined" || !chrome.runtime?.id || !chrome.storage?.sync) {
    return { ...DEFAULT_SETTINGS };
  }
  try {
    const stored = await chrome.storage.sync.get(DEFAULT_SETTINGS);
    return normalizeSettings(stored as Partial<ExtensionSettings>);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

let saveQueue: Promise<unknown> = Promise.resolve();

export function saveSettings(partial: Partial<ExtensionSettings>): Promise<ExtensionSettings> {
  const result = saveQueue.then(async () => {
    const current = await loadSettings();
    const next = normalizeSettings({ ...current, ...partial });
    if (typeof chrome !== "undefined" && chrome.runtime?.id && chrome.storage?.sync) {
      await chrome.storage.sync.set(next);
    }
    return next;
  });
  saveQueue = result.catch(() => {});
  return result;
}

export function onSettingsChanged(callback: (settings: ExtensionSettings) => void): () => void {
  if (typeof chrome === "undefined" || !chrome.storage?.onChanged) {
    return () => {};
  }

  const listener = (changes: Record<string, chrome.storage.StorageChange>, areaName: string) => {
    if (areaName !== "sync") return;
    const keys = Object.keys(DEFAULT_SETTINGS);
    if (!keys.some((k) => k in changes)) return;
    void loadSettings().then(callback);
  };

  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}
