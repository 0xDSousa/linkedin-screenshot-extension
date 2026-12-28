import { loadSettings, onSettingsChanged } from "../shared/settings";
import { DEFAULT_SETTINGS, type ExtensionSettings } from "../shared/types";
import { ExtensionContextInvalidatedError, capturePost } from "./capturer";
import { findEnclosingPost, findPostElements } from "./detector";
import { PostTabOverlay } from "./overlay";
import { isSupportedPostPage } from "./routes";

function hasBlockingModalOpen(): boolean {
  return (
    document.querySelector(
      '[role="dialog"][aria-modal="true"], .artdeco-modal-overlay--visible'
    ) !== null
  );
}

function init() {
  // Guard against double injection in the same document.
  const win = window as unknown as Record<string, boolean>;
  if (win.__liScreenshotExtInitialized) return;
  win.__liScreenshotExtInitialized = true;

  let settings: ExtensionSettings = { ...DEFAULT_SETTINGS };
  let isCapturing = false;
  let lastPathname = window.location.pathname;
  let lastHoveredPost: HTMLElement | null = null;
  let scanTimer: number | null = null;
  let invalidated = false;
  const knownPosts = new Set<HTMLElement>();

  const overlay = new PostTabOverlay(settings.tabSide, (postEl) => {
    void handleCapture(postEl);
  });

  function clearActivePost(immediate = false) {
    lastHoveredPost = null;
    if (immediate) {
      overlay.hideImmediately();
    } else {
      overlay.setActivePost(null);
    }
  }

  function syncRouteAndPosts() {
    if (invalidated) return;
    lastPathname = window.location.pathname;

    if (!isSupportedPostPage(lastPathname)) {
      knownPosts.clear();
      clearActivePost(true);
      return;
    }

    const found = findPostElements(document, { requireVisible: true });
    knownPosts.clear();
    for (const el of found) {
      knownPosts.add(el);
    }
    if (lastHoveredPost && !knownPosts.has(lastHoveredPost)) {
      clearActivePost(true);
    }
  }

  function scheduleRefresh() {
    if (invalidated || scanTimer !== null) return;
    scanTimer = window.setTimeout(() => {
      scanTimer = null;
      syncRouteAndPosts();
    }, 250);
  }

  const observer = new MutationObserver(() => {
    if (window.location.pathname !== lastPathname) {
      syncRouteAndPosts();
      return;
    }
    scheduleRefresh();
  });

  async function handleCapture(postEl: HTMLElement) {
    if (isCapturing) return;
    isCapturing = true;
    overlay.setCapturing(true);

    try {
      await capturePost(postEl, settings, overlay);
      overlay.showToast("Screenshot saved", "success", 2400);
    } catch (err) {
      if (err instanceof ExtensionContextInvalidatedError) {
        invalidated = true;
        observer.disconnect();
        clearActivePost(true);
        overlay.showToast("Extension updated — refresh this LinkedIn tab", "error", 5000);
        return;
      }
      const msg = err instanceof Error ? err.message : "Failed to capture post";
      console.error("[LinkedIn Post Screenshot]", err);
      overlay.showToast(msg, "error", 3600);
    } finally {
      isCapturing = false;
      overlay.setCapturing(false);
    }
  }

  // Hover tracking via delegation on document.
  document.addEventListener(
    "pointerover",
    (event) => {
      if (isCapturing || invalidated) return;

      if (window.location.pathname !== lastPathname) {
        syncRouteAndPosts();
      }
      if (!isSupportedPostPage(window.location.pathname) || hasBlockingModalOpen()) {
        clearActivePost(true);
        return;
      }

      const target = event.target;
      // Keep current post active while interacting with our side tab.
      if (target instanceof Node && overlay.hostElement.contains(target)) {
        overlay.keepAlive();
        return;
      }

      const post = findEnclosingPost(target, knownPosts);
      if (post === null && overlay.isPointerInStickyZone(event.clientX, event.clientY)) {
        overlay.keepAlive();
        return;
      }

      if (post !== lastHoveredPost || (post !== null && !overlay.isTabVisible())) {
        lastHoveredPost = post;
        overlay.setActivePost(post);
      }
    },
    { passive: true }
  );

  // Keep the tab alive as the pointer moves through the sticky gutter corridor toward it.
  document.addEventListener(
    "pointermove",
    (event) => {
      if (isCapturing || invalidated || !overlay.isTabVisible()) return;
      if (overlay.isPointerInStickyZone(event.clientX, event.clientY)) {
        overlay.keepAlive();
      } else if (lastHoveredPost === null) {
        overlay.setActivePost(null);
      }
    },
    { passive: true }
  );

  // If the user leaves the document window, hide the tab gracefully.
  document.addEventListener("pointerleave", () => {
    if (isCapturing) return;
    clearActivePost();
  });

  // React to browser back/forward SPA route changes immediately.
  window.addEventListener("popstate", () => {
    if (isCapturing) return;
    syncRouteAndPosts();
  });

  // Watch for newly loaded posts during infinite scroll and SPA navigation.
  observer.observe(document.body, { childList: true, subtree: true });

  // Initial scan + settings hydration.
  syncRouteAndPosts();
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
