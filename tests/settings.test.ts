import { afterEach, describe, expect, it, vi } from "vitest";
import { loadSettings, saveSettings } from "../src/shared/settings";
import { DEFAULT_SETTINGS } from "../src/shared/types";

describe("settings", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("serializes concurrent saveSettings calls without losing updates", async () => {
    let store: Record<string, unknown> = { ...DEFAULT_SETTINGS };

    vi.stubGlobal("chrome", {
      runtime: { id: "test-ext-id" },
      storage: {
        sync: {
          get: async (defaults: Record<string, unknown>) => {
            await new Promise((resolve) => setTimeout(resolve, 10));
            return { ...defaults, ...store };
          },
          set: async (next: Record<string, unknown>) => {
            await new Promise((resolve) => setTimeout(resolve, 10));
            store = { ...next };
          },
        },
        onChanged: {
          addListener: () => {},
          removeListener: () => {},
        },
      },
    });

    await Promise.all([
      saveSettings({ hideSocialCounts: true }),
      saveSettings({ tabSide: "left" }),
    ]);

    const finalSettings = await loadSettings();
    expect(finalSettings.hideSocialCounts).toBe(true);
    expect(finalSettings.tabSide).toBe("left");
    expect(finalSettings.hideActionBar).toBe(true);
    expect(finalSettings.hideSocialContext).toBe(true);
    expect(finalSettings.hideAuthorTools).toBe(true);
    expect(finalSettings.hideHeaderControls).toBe(true);
    expect(finalSettings.roundedCorners).toBe(true);
  });

  it("recovers the save queue after a rejected write", async () => {
    let store: Record<string, unknown> = { ...DEFAULT_SETTINGS };
    let failNext = true;

    vi.stubGlobal("chrome", {
      runtime: { id: "test-ext-id" },
      storage: {
        sync: {
          get: async (defaults: Record<string, unknown>) => ({ ...defaults, ...store }),
          set: async (next: Record<string, unknown>) => {
            if (failNext) {
              failNext = false;
              throw new Error("Quota exceeded");
            }
            store = { ...next };
          },
        },
        onChanged: {
          addListener: () => {},
          removeListener: () => {},
        },
      },
    });

    await expect(saveSettings({ hideHeaderControls: true })).rejects.toThrow("Quota exceeded");
    const recovered = await saveSettings({ expandSeeMore: true });
    expect(recovered.expandSeeMore).toBe(true);
    expect(store.expandSeeMore).toBe(true);
  });
});
