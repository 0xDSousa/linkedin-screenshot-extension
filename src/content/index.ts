import { loadSettings, onSettingsChanged } from "../shared/settings";
import { DEFAULT_SETTINGS, type ExtensionSettings } from "../shared/types";
import { capturePost } from "./capturer";
import { findEnclosingPost, findPostElements } from "./detector";
import { PostTabOverlay } from "./overlay";

function init() {
  // Guard against double injection in the same document.
  const win = window as unknown as Record<string, boolean>;
  if (win.__liScreenshotExtInitialized) return;
  win.__liScreenshotExtInitialized = true;

  let settings: ExtensionSettings = { ...DEFAULT_SETTINGS };
  let isCapturing = false;
  const knownPosts = new Set<HTMLElement>();

  const overlay = new PostTabOverlay(settings.tabSide, (postEl) => {
    void handleCapture(postEl);
  });

  async function handleCapture(postEl: HTMLElement) {
    if (isCapturing) return;
    isCapturing = true;
    overlay.setCapturing(true);

    try {
      await capturePost(postEl, settings, overlay);
      overlay.showToast("Screenshot saved", "success", 2400);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to capture post";
      console.error("[LinkedIn Post Screenshot]", err);
      overlay.showToast(msg, "error", 3600);
    } finally {
      isCapturing = false;
      overlay.setCapturing(false);
    }
  }

  function refreshPosts() {
    const found = findPostElements(document, { requireVisible: true });
    knownPosts.clear();
    for (const el of found) {
      knownPosts.add(el);
    }
  }

  let scanTimer: number | null = null;
  function scheduleRefresh() {
    if (scanTimer !== null) return;
    scanTimer = window.setTimeout(() => {
      scanTimer = null;
      refreshPosts();
    }, 250);
  }

  // Hover tracking via delegation on document.
  let lastHoveredPost: HTMLElement | null = null;
  document.addEventListener(
    "pointerover",
    (event) => {
      if (isCapturing) return;
      const target = event.target;
      // Keep current post active while interacting with our side tab.
      if (target instanceof Node && overlay.hostElement.contains(target)) {
        return;
      }

      const post = findEnclosingPost(target, knownPosts);
      if (post !== lastHoveredPost || (post !== null && !overlay.isTabVisible())) {
        lastHoveredPost = post;
        overlay.setActivePost(post);
      }
    },
    { passive: true }
  );

  // If the user leaves the document window, hide the tab gracefully.
  document.addEventListener("pointerleave", () => {
    if (isCapturing) return;
    lastHoveredPost = null;
    overlay.setActivePost(null);
  });

  // Watch for newly loaded posts during infinite scroll and SPA navigation.
  const observer = new MutationObserver(() => {
    scheduleRefresh();
  });
  observer.observe(document.body, { childList: true, subtree: true });

  // Initial scan + settings hydration.
  refreshPosts();
  void loadSettings().then((loaded) => {
    settings = loaded;
    overlay.setTabSide(settings.tabSide);
  });
  onSettingsChanged((updated) => {
    settings = updated;
    overlay.setTabSide(settings.tabSide);
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init, { once: true });
} else {
  init();
}
