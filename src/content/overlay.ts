import { computeTabPosition, isPointerInStickyZone } from "../shared/geometry";
import type { TabSide } from "../shared/types";
import { findAuthorAnchorElement } from "./detector";

const HOST_ID = "li-screenshot-ext-root";
const TAB_WIDTH = 28;
const TAB_HEIGHT = 36;
const HOVER_GRACE_MS = 900;

const CAMERA_ICON_SVG = `
<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path>
  <circle cx="12" cy="13" r="4"></circle>
</svg>
`;

const SPINNER_ICON_SVG = `
<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true" class="spin">
  <path d="M21 12a9 9 0 1 1-6.219-8.56"></path>
</svg>
`;

const STYLES = `
:host {
  all: initial;
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 2147483640;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
}

.tab-btn {
  position: fixed;
  top: 0;
  left: 0;
  width: ${TAB_WIDTH}px;
  height: ${TAB_HEIGHT}px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid rgba(0, 0, 0, 0.14);
  background: rgba(255, 255, 255, 0.96);
  color: #0a66c2;
  cursor: pointer;
  padding: 0;
  margin: 0;
  pointer-events: auto;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.14);
  opacity: 0;
  transform: scale(0.92);
  transition: opacity 0.12s ease, transform 0.12s ease, background-color 0.12s ease, color 0.12s ease;
  visibility: hidden;
}

/* Invisible hit-area apron around the button so near-edge hover/clicks stay locked on. */
.tab-btn::before {
  content: "";
  position: absolute;
  inset: -8px;
}

.tab-btn.visible {
  opacity: 0.92;
  transform: scale(1);
  visibility: visible;
}

.tab-btn.visible:hover,
.tab-btn.visible:focus-visible {
  opacity: 1;
  background: #0a66c2;
  color: #ffffff;
  border-color: #0a66c2;
  outline: none;
}

.tab-btn.side-right {
  border-left: none;
  border-radius: 0 8px 8px 0;
}

.tab-btn.side-left {
  border-right: none;
  border-radius: 8px 0 0 8px;
}

.tab-btn.inside {
  border: 1px solid rgba(0, 0, 0, 0.16);
  border-radius: 8px;
}

.tab-btn.capturing {
  opacity: 1;
  background: #0a66c2;
  color: #ffffff;
  border-color: #0a66c2;
  cursor: wait;
}

:host(.dark) .tab-btn {
  background: rgba(27, 31, 35, 0.95);
  color: #70b5f9;
  border-color: rgba(255, 255, 255, 0.18);
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.45);
}

:host(.dark) .tab-btn.visible:hover,
:host(.dark) .tab-btn.visible:focus-visible,
:host(.dark) .tab-btn.capturing {
  background: #70b5f9;
  color: #0b1622;
  border-color: #70b5f9;
}

.spin {
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

.toast {
  position: fixed;
  right: 20px;
  bottom: 20px;
  padding: 9px 14px;
  border-radius: 8px;
  font-size: 12.5px;
  font-weight: 500;
  line-height: 1.3;
  color: #ffffff;
  background: #1b1f23;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.25);
  opacity: 0;
  transform: translateY(8px);
  transition: opacity 0.16s ease, transform 0.16s ease;
  pointer-events: none;
  max-width: 300px;
}

.toast.visible {
  opacity: 1;
  transform: translateY(0);
}

.toast.success {
  background: #057642;
}

.toast.error {
  background: #b24020;
}

.toast.info {
  background: #0a66c2;
}
`;

export type ToastKind = "info" | "success" | "error";

function isDarkMode(): boolean {
  if (document.documentElement.classList.contains("theme--dark")) return true;
  if (document.body?.classList.contains("theme--dark")) return true;
  const themeAttr = document.documentElement.getAttribute("data-theme") ?? "";
  if (themeAttr.toLowerCase().includes("dark")) return true;
  const bg = window.getComputedStyle(document.body || document.documentElement).backgroundColor;
  const m = bg.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (m) {
    const lum = 0.299 * Number(m[1]) + 0.587 * Number(m[2]) + 0.114 * Number(m[3]);
    if (lum < 90) return true;
  }
  return false;
}

export class PostTabOverlay {
  public readonly hostElement: HTMLElement;
  private readonly shadow: ShadowRoot;
  private readonly button: HTMLButtonElement;
  private readonly toast: HTMLDivElement;

  private activePost: HTMLElement | null = null;
  private activeAuthorAnchor: HTMLElement | null = null;
  private tabSide: TabSide;
  private isButtonHovered = false;
  private isCapturing = false;
  private hideTimer: number | null = null;
  private toastTimer: number | null = null;
  private rafId: number | null = null;
  private readonly onCaptureClick: (postEl: HTMLElement) => void;

  private readonly handleScrollOrResize = () => {
    this.scheduleReposition();
  };

  constructor(tabSide: TabSide, onCaptureClick: (postEl: HTMLElement) => void) {
    this.tabSide = tabSide;
    this.onCaptureClick = onCaptureClick;

    // Reuse or remove any stale root (e.g. after extension reload).
    const existing = document.getElementById(HOST_ID);
    if (existing) existing.remove();

    this.hostElement = document.createElement("div");
    this.hostElement.id = HOST_ID;
    this.shadow = this.hostElement.attachShadow({ mode: "open" });

    const styleEl = document.createElement("style");
    styleEl.textContent = STYLES;

    this.button = document.createElement("button");
    this.button.type = "button";
    this.button.className = "tab-btn";
    this.button.title = "Screenshot this post (PNG)";
    this.button.setAttribute("aria-label", "Screenshot this post");
    this.button.innerHTML = CAMERA_ICON_SVG;

    this.toast = document.createElement("div");
    this.toast.className = "toast";
    this.toast.setAttribute("role", "status");
    this.toast.setAttribute("aria-live", "polite");

    this.shadow.append(styleEl, this.button, this.toast);
    document.body.appendChild(this.hostElement);

    this.button.addEventListener("mouseenter", () => {
      this.isButtonHovered = true;
      this.clearHideTimer();
    });
    this.button.addEventListener("mouseleave", () => {
      this.isButtonHovered = false;
      this.scheduleHide();
    });
    this.button.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.activePost && !this.isCapturing) {
        this.onCaptureClick(this.activePost);
      }
    });

    window.addEventListener("scroll", this.handleScrollOrResize, { passive: true, capture: true });
    window.addEventListener("resize", this.handleScrollOrResize, { passive: true });
    this.syncTheme();
  }

  public setTabSide(side: TabSide): void {
    this.tabSide = side;
    this.repositionNow();
  }

  public isTabVisible(): boolean {
    return this.button.classList.contains("visible");
  }

  public setActivePost(postEl: HTMLElement | null): void {
    this.clearHideTimer();
    if (postEl === null) {
      if (!this.isButtonHovered && !this.isCapturing) {
        this.scheduleHide();
      }
      return;
    }

    if (this.activePost !== postEl) {
      this.activePost = postEl;
      this.activeAuthorAnchor = findAuthorAnchorElement(postEl);
      this.syncTheme();
    }
    this.repositionNow();
  }

  public keepAlive(): void {
    this.clearHideTimer();
  }

  public hideImmediately(): void {
    this.clearHideTimer();
    this.activePost = null;
    this.activeAuthorAnchor = null;
    this.button.classList.remove("visible");
  }

  public isPointerInStickyZone(clientX: number, clientY: number): boolean {
    if (!this.activePost?.isConnected || !this.isTabVisible()) {
      return false;
    }
    return isPointerInStickyZone(
      clientX,
      clientY,
      this.activePost.getBoundingClientRect(),
      this.button.getBoundingClientRect(),
      this.tabSide
    );
  }

  public setCapturing(capturing: boolean): void {
    this.isCapturing = capturing;
    this.button.classList.toggle("capturing", capturing);
    this.button.innerHTML = capturing ? SPINNER_ICON_SVG : CAMERA_ICON_SVG;
    if (!capturing) {
      this.repositionNow();
    }
  }

  public showToast(message: string, kind: ToastKind = "info", durationMs = 2400): void {
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    this.toast.textContent = message;
    this.toast.className = `toast visible ${kind}`;
    if (durationMs > 0) {
      this.toastTimer = window.setTimeout(() => {
        this.toast.classList.remove("visible");
        this.toastTimer = null;
      }, durationMs);
    }
  }

  public destroy(): void {
    this.clearHideTimer();
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    window.removeEventListener("scroll", this.handleScrollOrResize, true);
    window.removeEventListener("resize", this.handleScrollOrResize);
    this.hostElement.remove();
  }

  private syncTheme(): void {
    this.hostElement.classList.toggle("dark", isDarkMode());
  }

  private clearHideTimer(): void {
    if (this.hideTimer !== null) {
      window.clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
  }

  private scheduleHide(): void {
    this.clearHideTimer();
    this.hideTimer = window.setTimeout(() => {
      if (!this.isButtonHovered && !this.isCapturing) {
        this.activePost = null;
        this.activeAuthorAnchor = null;
        this.button.classList.remove("visible");
      }
      this.hideTimer = null;
    }, HOVER_GRACE_MS);
  }

  private scheduleReposition(): void {
    if (this.rafId !== null) return;
    this.rafId = requestAnimationFrame(() => {
      this.rafId = null;
      this.repositionNow();
    });
  }

  private repositionNow(): void {
    if (!this.activePost?.isConnected) {
      this.activePost = null;
      this.activeAuthorAnchor = null;
      this.button.classList.remove("visible");
      return;
    }

    let anchorCenterY: number | null = null;
    if (this.activeAuthorAnchor?.isConnected) {
      const anchorRect = this.activeAuthorAnchor.getBoundingClientRect();
      if (anchorRect.height > 0 && anchorRect.width > 0) {
        anchorCenterY = anchorRect.top + anchorRect.height / 2;
      }
    }

    const rect = this.activePost.getBoundingClientRect();
    const pos = computeTabPosition(
      rect,
      window.innerWidth,
      window.innerHeight,
      this.tabSide,
      TAB_WIDTH,
      TAB_HEIGHT,
      anchorCenterY
    );

    if (!pos.visible) {
      this.button.classList.remove("visible");
      return;
    }

    this.button.style.left = `${pos.left}px`;
    this.button.style.top = `${pos.top}px`;
    this.button.classList.toggle("side-right", this.tabSide === "right" && !pos.inside);
    this.button.classList.toggle("side-left", this.tabSide === "left" && !pos.inside);
    this.button.classList.toggle("inside", pos.inside);
    this.button.classList.add("visible");
  }
}
