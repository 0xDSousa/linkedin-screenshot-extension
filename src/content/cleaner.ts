import type { ExtensionSettings } from "../shared/types";
import { matchActionKind } from "./detector";

const KNOWN_SOCIAL_CONTEXT_SELECTORS = [
  ".update-components-header",
  ".feed-shared-header",
  '[data-view-name="feed-header"]',
  '[data-view-name="feed-social-context"]',
].join(",");

const KNOWN_BOOST_SELECTORS = [
  ".boost-post-upsell",
  ".feed-shared-update-v2__boost-banner",
  '[data-view-name*="boost"]',
  '[data-test-id*="boost"]',
].join(",");

const KNOWN_ANALYTICS_SELECTORS = [
  ".analytics-entry-point",
  ".content-analytics-entry-point",
  ".ca-entry-point",
  '[data-view-name*="analytics"]',
].join(",");

const KNOWN_ACTION_BAR_SELECTORS = [
  ".feed-shared-social-action-bar",
  ".social-details-social-actions",
  '[data-view-name="feed-action-bar"]',
].join(",");

const KNOWN_SOCIAL_COUNTS_SELECTORS = [
  ".social-details-social-counts",
  '[data-view-name="feed-reaction-count"]',
  ".update-v2-social-activity__counts",
].join(",");

const KNOWN_OVERLAY_SELECTORS = [
  "#global-nav",
  ".global-nav",
  "#msg-overlay",
  ".msg-overlay-container",
  ".artdeco-toasts",
  ".feed-new-update-pill",
  '[role="banner"]',
  "body > header",
].join(",");

const AUTHOR_LINK_SELECTOR = 'a[href*="/in/"], a[href*="/company/"], a[href*="/school/"]';

export const SOCIAL_CONTEXT_TEXT_RE =
  /^(?:followed by\b.+|based on your\b.+|because you\b.+|suggested(?:\s+for\s+you)?|from your network|recommended for you|popular on linkedin|featured|trending|promoted|.+?\s+and\s+\d+\s+other\s+connections?\s+follow\b.+|.+?\s+(?:likes?|liked|loves?|loved|celebrates?|celebrated|supports?|supported|finds?\s+this\s+(?:insightful|funny)|found\s+this\s+(?:insightful|funny)|commented\s+on|reposted|shared|reacted\s+to)\s+this|.+?\s+and\s+\d+\s+others?\s+(?:like|liked|love|loved|celebrate|celebrated|support|supported|commented(?:\s+on)?|reposted|reacted(?:\s+to)?|follow|followed)(?:\s+this)?)$/i;

const TIMESTAMP_PATTERN_RE = /\b(?:now|\d+\s*(?:m|min|h|hr|d|day|w|wk|mo|yr)s?)\s*[•·]/i;

function getNonButtonText(el: Element): string {
  let out = "";
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      out += node.textContent ?? "";
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const elem = node as Element;
    if (elem.tagName === "BUTTON" || elem.getAttribute("role") === "button") {
      return;
    }
    if (
      elem.tagName === "SVG" ||
      elem.tagName === "svg" ||
      elem.tagName === "SCRIPT" ||
      elem.tagName === "STYLE"
    ) {
      return;
    }
    for (const child of Array.from(elem.childNodes)) {
      walk(child);
    }
  };
  walk(el);
  return out.replace(/\s+/g, " ").trim();
}

function containsPostBodyOrTimestamp(el: Element): boolean {
  if (el.querySelector("video")) return true;
  const text = getNonButtonText(el);
  if (text.length > 140) return true;
  if (TIMESTAMP_PATTERN_RE.test(text)) return true;
  return false;
}

function isEmptyDividerElement(el: HTMLElement): boolean {
  if (el.tagName === "HR") return true;
  if (el.tagName !== "DIV") return false;
  if ((el.textContent ?? "").trim().length > 0) return false;
  if (el.querySelector("img, video, svg, input, textarea, button, a")) return false;
  const rect = el.getBoundingClientRect();
  return rect.height <= 2;
}

function findFirstTimestampElement(postEl: HTMLElement): Element | null {
  const candidates = Array.from(postEl.querySelectorAll("span, div, p, time"));
  for (const el of candidates) {
    if (el.children.length > 3) continue;
    const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();
    if (text.length > 0 && text.length <= 40 && TIMESTAMP_PATTERN_RE.test(text)) {
      return el;
    }
  }
  return null;
}

function findFirstNonSocialAuthorLink(postEl: HTMLElement): Element | null {
  const links = Array.from(postEl.querySelectorAll(AUTHOR_LINK_SELECTOR));
  for (const link of links) {
    let anc: Element | null = link.parentElement;
    let inSocialBanner = false;
    for (let depth = 0; depth < 3 && anc && anc !== postEl; depth++) {
      if (containsPostBodyOrTimestamp(anc)) break;
      if (SOCIAL_CONTEXT_TEXT_RE.test(getNonButtonText(anc))) {
        inSocialBanner = true;
        break;
      }
      anc = anc.parentElement;
    }
    if (!inSocialBanner) {
      return link;
    }
  }
  return null;
}

export function findSocialContextHeader(postEl: HTMLElement): HTMLElement | null {
  const known = postEl.querySelector<HTMLElement>(KNOWN_SOCIAL_CONTEXT_SELECTORS);
  if (known && postEl.contains(known) && !containsPostBodyOrTimestamp(known)) {
    return known;
  }

  const firstTimestamp = findFirstTimestampElement(postEl);
  // Even without a timestamp, never scan past the first non-social-context author link
  // so body prose like `<p>Suggested</p>` is never mistakenly removed.
  const boundaryEl = firstTimestamp ?? findFirstNonSocialAuthorLink(postEl);

  // Scan elements in the upper portion of the post (before the boundary element, if present).
  const elements = Array.from(
    postEl.querySelectorAll<HTMLElement>("div, header, section, p, span")
  );
  let match: HTMLElement | null = null;

  for (const el of elements) {
    if (boundaryEl) {
      const pos = el.compareDocumentPosition(boundaryEl);
      // Skip elements that contain or follow the boundary (author header / post body).
      if (
        el === boundaryEl ||
        el.contains(boundaryEl) ||
        !(pos & Node.DOCUMENT_POSITION_FOLLOWING)
      ) {
        continue;
      }
    }
    if (el.tagName === "BUTTON" || el.closest('button, [role="button"]')) continue;
    if (containsPostBodyOrTimestamp(el)) continue;

    const text = getNonButtonText(el);
    if (text.length === 0 || text.length > 120) continue;

    if (SOCIAL_CONTEXT_TEXT_RE.test(text)) {
      match = el;
      break;
    }
  }

  if (!match) {
    return null;
  }

  // Climb up to the outermost banner row that still only represents the social-context line
  // (plus its avatar and right-side "..." / "×" control buttons).
  let current: HTMLElement = match;
  let currentText = getNonButtonText(current);

  while (current.parentElement && current.parentElement !== postEl) {
    const parent = current.parentElement;
    if (boundaryEl && parent.contains(boundaryEl)) break;
    if (containsPostBodyOrTimestamp(parent)) break;

    const parentText = getNonButtonText(parent);
    if (!SOCIAL_CONTEXT_TEXT_RE.test(parentText)) break;
    // Stop if climbing up pulls in a different block of text (e.g. an unrelated author row).
    if (parentText !== currentText && parentText.length > currentText.length + 12) break;

    current = parent;
    currentText = parentText;
  }

  return current;
}

const BOOST_CONTROL_RE = /^(?:boost|promote)(?:\s+this)?(?:\s+post)?$/i;
const BOOST_BANNER_TEXT_RE = /^(?:promote|boost)\s+this\s+post\b/i;
const ANALYTICS_CONTROL_RE = /^(?:view|see|show)\s+(?:post\s+)?analytics$/i;

function isSmallIconImage(img: HTMLImageElement): boolean {
  const attrW = parseFloat(img.getAttribute("width") ?? "");
  const attrH = parseFloat(img.getAttribute("height") ?? "");
  if (Number.isFinite(attrW) && Number.isFinite(attrH) && attrW > 0 && attrH > 0) {
    return attrW <= 32 && attrH <= 32;
  }
  if (img.naturalWidth > 0 && img.naturalHeight > 0) {
    return img.naturalWidth <= 32 && img.naturalHeight <= 32;
  }
  const rect = img.getBoundingClientRect();
  if (rect.width > 0 && rect.height > 0) {
    return rect.width <= 32 && rect.height <= 32;
  }
  return false;
}

function hasMediaImage(el: Element): boolean {
  const imgs = Array.from(el.querySelectorAll("img"));
  return imgs.some((img) => !isSmallIconImage(img));
}

function climbAuthorToolContainer(
  seed: HTMLElement,
  postEl: HTMLElement,
  actionBar: HTMLElement | null
): HTMLElement {
  let current = seed;
  while (current.parentElement && current.parentElement !== postEl) {
    const parent = current.parentElement;
    if (parent.querySelector(AUTHOR_LINK_SELECTOR)) break;
    if (containsPostBodyOrTimestamp(parent)) break;
    if (actionBar?.contains(parent) || (actionBar && parent.contains(actionBar))) break;
    if (hasMediaImage(parent)) break;
    current = parent;
  }
  return current;
}

export function findBoostBanner(postEl: HTMLElement): HTMLElement | null {
  const known = postEl.querySelector<HTMLElement>(KNOWN_BOOST_SELECTORS);
  if (known && !containsPostBodyOrTimestamp(known) && !known.querySelector(AUTHOR_LINK_SELECTOR)) {
    return known;
  }

  const actionBar = findActionBar(postEl);
  let seed: HTMLElement | null = null;

  const controls = Array.from(postEl.querySelectorAll<HTMLElement>('button, a, [role="button"]'));
  for (const el of controls) {
    if (actionBar?.contains(el)) continue;
    const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();
    const aria = (el.getAttribute("aria-label") ?? "").trim();
    if (
      (text.length > 0 && text.length <= 32 && BOOST_CONTROL_RE.test(text)) ||
      (aria.length > 0 && aria.length <= 32 && BOOST_CONTROL_RE.test(aria))
    ) {
      seed = el;
      break;
    }
  }

  if (!seed) {
    const firstTimestamp = findFirstTimestampElement(postEl);
    if (firstTimestamp) {
      const elements = Array.from(
        postEl.querySelectorAll<HTMLElement>("div, header, section, p, span")
      );
      for (const el of elements) {
        const pos = el.compareDocumentPosition(firstTimestamp);
        if (
          el === firstTimestamp ||
          el.contains(firstTimestamp) ||
          !(pos & Node.DOCUMENT_POSITION_FOLLOWING)
        ) {
          continue;
        }
        if (containsPostBodyOrTimestamp(el) || el.querySelector(AUTHOR_LINK_SELECTOR)) continue;
        const text = getNonButtonText(el);
        if (text.length > 0 && text.length <= 140 && BOOST_BANNER_TEXT_RE.test(text)) {
          seed = el;
          break;
        }
      }
    }
  }

  if (!seed) {
    return null;
  }

  return climbAuthorToolContainer(seed, postEl, actionBar);
}

export function findAnalyticsBar(postEl: HTMLElement): HTMLElement | null {
  const known = postEl.querySelector<HTMLElement>(KNOWN_ANALYTICS_SELECTORS);
  if (known && !containsPostBodyOrTimestamp(known) && !known.querySelector(AUTHOR_LINK_SELECTOR)) {
    return known;
  }

  const actionBar = findActionBar(postEl);
  let seed: HTMLElement | null = postEl.querySelector<HTMLElement>('a[href*="/analytics/"]');

  if (!seed) {
    const controls = Array.from(postEl.querySelectorAll<HTMLElement>('a, button, [role="button"]'));
    for (const el of controls) {
      if (actionBar?.contains(el)) continue;
      const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();
      const aria = (el.getAttribute("aria-label") ?? "").trim();
      if (ANALYTICS_CONTROL_RE.test(text) || ANALYTICS_CONTROL_RE.test(aria)) {
        seed = el;
        break;
      }
    }
  }

  if (!seed) {
    return null;
  }

  return climbAuthorToolContainer(seed, postEl, actionBar);
}

export function findActionBar(postEl: HTMLElement): HTMLElement | null {
  const known = postEl.querySelector<HTMLElement>(KNOWN_ACTION_BAR_SELECTORS);
  if (known) {
    return known;
  }

  // Class-agnostic fallback: locate Like/Comment/Repost/Send buttons inside postEl
  // and score compact ancestors so comments/reaction pickers below the bar don't confuse us.
  const buttons = Array.from(postEl.querySelectorAll<HTMLElement>('button, [role="button"]'));
  const actionButtons: Array<{ el: HTMLElement; kind: string }> = [];

  for (const btn of buttons) {
    const kind = matchActionKind(btn);
    if (kind) {
      actionButtons.push({ el: btn, kind });
    }
  }

  if (actionButtons.length < 2) {
    return null;
  }

  const candidateMap = new Map<HTMLElement, number>();
  for (const { el } of actionButtons) {
    let anc: HTMLElement | null = el.parentElement;
    for (let depth = 0; depth < 4 && anc && anc !== postEl; depth++) {
      if (anc.querySelector(AUTHOR_LINK_SELECTOR)) {
        break;
      }
      const proseLength = (anc.textContent ?? "").replace(/\s+/g, " ").trim().length;
      if (proseLength > 160) {
        break;
      }
      const kinds = new Set<string>();
      for (const item of actionButtons) {
        if (anc.contains(item.el)) {
          kinds.add(item.kind);
        }
      }
      if (kinds.size >= 2) {
        candidateMap.set(anc, kinds.size);
        break;
      }
      anc = anc.parentElement;
    }
  }

  if (candidateMap.size === 0) {
    return null;
  }

  // Deduplicate nested candidates (keep the tightest or outermost compact bar).
  // Here each button added its tightest valid ancestor; prefer higher distinct kind count,
  // and tie-break to the earliest in DOM order (main post action bar precedes comments).
  const candidates = Array.from(candidateMap.entries());
  // Also allow a shared parent that combines multiple tight sub-bars if compact and author-free.
  const expanded = new Map<HTMLElement, number>(candidateMap);
  for (const [el] of candidates) {
    const parent = el.parentElement;
    if (!parent || parent === postEl) continue;
    if (parent.querySelector(AUTHOR_LINK_SELECTOR)) continue;
    const proseLength = (parent.textContent ?? "").replace(/\s+/g, " ").trim().length;
    if (proseLength > 160) continue;
    const kinds = new Set<string>();
    for (const item of actionButtons) {
      if (parent.contains(item.el)) {
        kinds.add(item.kind);
      }
    }
    if (kinds.size > (expanded.get(el) ?? 0)) {
      expanded.set(parent, kinds.size);
    }
  }

  let bestEl: HTMLElement | null = null;
  let bestKinds = -1;

  for (const [el, kindCount] of expanded.entries()) {
    if (kindCount > bestKinds) {
      bestEl = el;
      bestKinds = kindCount;
    } else if (kindCount === bestKinds && bestEl) {
      const pos = bestEl.compareDocumentPosition(el);
      if (pos & Node.DOCUMENT_POSITION_CONTAINS) {
        // Prefer the tighter container when kind counts are equal.
        bestEl = el;
      } else if (pos & Node.DOCUMENT_POSITION_PRECEDING) {
        bestEl = el;
      }
    }
  }

  if (!bestEl) {
    return null;
  }

  // If the action bar is wrapped in a thin container with only an optional <hr>, return that wrapper.
  const parent = bestEl.parentElement;
  if (parent && parent !== postEl && parent.children.length <= 2) {
    const siblingElements = Array.from(parent.children).filter((c) => c !== bestEl);
    const onlyDividerSiblings = siblingElements.every(
      (sib) => sib.tagName === "HR" || (sib.textContent ?? "").trim().length === 0
    );
    if (onlyDividerSiblings && !parent.querySelector(AUTHOR_LINK_SELECTOR)) {
      return parent;
    }
  }

  return bestEl;
}

export function findSocialCountsRow(postEl: HTMLElement): HTMLElement | null {
  const known = postEl.querySelector<HTMLElement>(KNOWN_SOCIAL_COUNTS_SELECTORS);
  if (known) return known;

  const actionBar = findActionBar(postEl);
  if (!actionBar) return null;

  // Walk preceding siblings looking for a compact counts row (e.g. "42 reactions • 8 comments").
  let prev = actionBar.previousElementSibling;
  for (let i = 0; i < 3 && prev instanceof HTMLElement; i++) {
    if (prev.tagName === "HR") {
      prev = prev.previousElementSibling;
      continue;
    }
    const text = (prev.textContent ?? "").replace(/\s+/g, " ").trim();
    if (
      text.length > 0 &&
      text.length <= 120 &&
      /\b\d[\d,.kKmM]*\s*(reactions?|likes?|comments?|reposts?|shares?)?\b/i.test(text) &&
      (/\b(reactions?|likes?|comments?|reposts?|shares?)\b/i.test(text) ||
        prev.querySelector("img, svg"))
    ) {
      return prev;
    }
    break;
  }

  return null;
}

export function findHeaderControls(postEl: HTMLElement): HTMLElement[] {
  const controls = new Set<HTMLElement>();
  const actionBar = findActionBar(postEl);
  const buttons = Array.from(postEl.querySelectorAll<HTMLElement>('button, [role="button"]'));

  for (const btn of buttons) {
    if (actionBar?.contains(btn)) continue;
    const aria = (btn.getAttribute("aria-label") ?? "").trim();
    const text = (btn.textContent ?? "").replace(/\s+/g, " ").trim();
    const label = `${aria} ${text}`.trim();

    if (/^(follow|\+\s*follow|following|connect)\b/i.test(text) || /^follow\b/i.test(aria)) {
      controls.add(btn);
      continue;
    }
    if (
      /open.*menu|control menu|more options|more actions|post options|post actions|\bactions\s+for\b/i.test(
        aria
      ) ||
      /^more$/i.test(aria) ||
      /^(\.\.\.|…|⋯)$/.test(text) ||
      /^dismiss\b/i.test(aria) ||
      /hide this post/i.test(aria)
    ) {
      controls.add(btn);
      continue;
    }
    // Classic LinkedIn control menu / dismiss classes.
    if (
      btn.classList.contains("feed-shared-control-menu__trigger") ||
      btn.classList.contains("feed-shared-update-v2__control-menu-trigger") ||
      btn.classList.contains("feed-shared-control-menu__hide-post")
    ) {
      controls.add(btn);
      continue;
    }
    void label;
  }

  return Array.from(controls);
}

function findSeeMoreButton(postEl: HTMLElement): HTMLElement | null {
  const buttons = Array.from(postEl.querySelectorAll<HTMLElement>('button, [role="button"]'));
  for (const btn of buttons) {
    const text = (btn.textContent ?? "").replace(/\s+/g, " ").trim();
    const aria = (btn.getAttribute("aria-label") ?? "").trim();
    if (/^(…|\.\.\.)?\s*(?:see\s+)?more$/i.test(text) || /^(?:see|show)\s+more\b/i.test(aria)) {
      return btn;
    }
  }
  return null;
}

function findCommentSectionsAfterActionBar(
  actionBar: HTMLElement,
  postEl: HTMLElement
): HTMLElement[] {
  const toHide: HTMLElement[] = [];
  let node: Element | null = actionBar;

  // Climb briefly if actionBar is inside a thin wrapper whose next siblings are the comment box.
  while (node && node !== postEl) {
    let next = node.nextElementSibling;
    while (next instanceof HTMLElement) {
      const looksLikeComments =
        next.matches(
          '.comments-comments-list, .comments-comment-box, .social-details-social-activity__comment-box, [data-view-name*="comment"]'
        ) ||
        next.querySelector(
          'textarea, [contenteditable="true"], input[placeholder*="comment" i], [aria-label*="comment" i]'
        ) !== null ||
        /add a comment|be the first to comment/i.test(next.textContent ?? "");

      if (looksLikeComments || next.tagName === "HR") {
        toHide.push(next);
      }
      next = next.nextElementSibling;
    }
    node = node.parentElement;
  }

  return toHide;
}

function isFixedOrSticky(el: HTMLElement): boolean {
  if (typeof window === "undefined" || typeof window.getComputedStyle !== "function") {
    return false;
  }
  const pos = window.getComputedStyle(el).position;
  return pos === "fixed" || pos === "sticky";
}

const KNOWN_OVERLAY_LANDMARKS = [
  "header",
  "nav",
  '[role="banner"]',
  '[role="navigation"]',
  '[data-view-name*="nav"]',
  '[data-view-name*="header"]',
].join(",");

function collectOverlayElements(postEl: HTMLElement): HTMLElement[] {
  const overlays = new Set<HTMLElement>();

  for (const el of Array.from(document.querySelectorAll<HTMLElement>(KNOWN_OVERLAY_SELECTORS))) {
    if (!el.contains(postEl) && !postEl.contains(el)) {
      overlays.add(el);
    }
  }

  // Catch any fixed/sticky semantic nav/header landmarks regardless of DOM nesting depth.
  for (const el of Array.from(document.querySelectorAll<HTMLElement>(KNOWN_OVERLAY_LANDMARKS))) {
    if (!el.contains(postEl) && !postEl.contains(el) && isFixedOrSticky(el)) {
      overlays.add(el);
    }
  }

  // Deep scan along non-post branches (up to depth 8) for React-nested fixed/sticky navbars & docks.
  const scan = (parent: Element, depth: number, maxDepth: number) => {
    if (depth > maxDepth) return;
    for (const child of Array.from(parent.children)) {
      if (!(child instanceof HTMLElement)) continue;
      if (child === postEl || postEl.contains(child)) {
        continue;
      }
      if (child.contains(postEl)) {
        scan(child, depth + 1, maxDepth);
        continue;
      }
      if (isFixedOrSticky(child)) {
        overlays.add(child);
      } else {
        scan(child, depth + 1, maxDepth);
      }
    }
  };

  if (document.body) {
    scan(document.body, 0, 8);
  }

  // Walk up postEl's ancestors to document.body and scan each sibling subtree (depth 4)
  // so deeply nested fixed/sticky siblings inside React layout shells are always found.
  let anc: HTMLElement | null = postEl;
  while (anc?.parentElement && anc !== document.body) {
    const parent: HTMLElement = anc.parentElement;
    for (const sib of Array.from(parent.children)) {
      if (!(sib instanceof HTMLElement) || sib === anc || sib.contains(postEl)) continue;
      if (isFixedOrSticky(sib)) {
        overlays.add(sib);
      } else {
        scan(sib, 0, 4);
      }
    }
    anc = parent;
  }

  return Array.from(overlays);
}

function waitFrames(count = 2): Promise<void> {
  return new Promise((resolve) => {
    let remaining = count;
    const step = () => {
      if (--remaining <= 0) {
        resolve();
      } else {
        requestAnimationFrame(step);
      }
    };
    requestAnimationFrame(step);
  });
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface CapturePrepResult {
  restore: () => void;
  hideOccludingOverlays: () => boolean;
}

export async function prepareForCapture(
  postEl: HTMLElement,
  settings: ExtensionSettings,
  extensionHost?: HTMLElement | null,
  scrollContainer?: HTMLElement | null
): Promise<CapturePrepResult> {
  const savedStyles = new Map<HTMLElement, string>();
  const resumedVideos: HTMLVideoElement[] = [];

  const rememberStyle = (el: HTMLElement) => {
    if (!savedStyles.has(el)) {
      savedStyles.set(el, el.style.cssText);
    }
  };

  const applyImportant = (el: HTMLElement, prop: string, value: string) => {
    rememberStyle(el);
    el.style.setProperty(prop, value, "important");
  };

  // Optional: expand "...see more" / "... more" before measuring & hiding.
  if (settings.expandSeeMore) {
    const seeMore = findSeeMoreButton(postEl);
    if (seeMore) {
      seeMore.click();
      await delay(250);
      await waitFrames(2);
    }
  }

  // Hide top social-context banner ("Followed by ...", "X liked this", "Suggested", etc.)
  // and its trailing divider so only the core post remains.
  if (settings.hideSocialContext) {
    const socialHeader = findSocialContextHeader(postEl);
    if (socialHeader) {
      let next = socialHeader.nextElementSibling;
      applyImportant(socialHeader, "display", "none");

      if (next instanceof HTMLElement && isEmptyDividerElement(next)) {
        const afterDivider = next.nextElementSibling;
        applyImportant(next, "display", "none");
        next = afterDivider;
      }

      if (next instanceof HTMLElement && typeof window.getComputedStyle === "function") {
        const postPadTop = parseFloat(window.getComputedStyle(postEl).paddingTop || "0");
        const nextPadTop = parseFloat(window.getComputedStyle(next).paddingTop || "0");
        if (postPadTop < 8 && nextPadTop < 8) {
          applyImportant(next, "padding-top", "12px");
        }
      }
    }
  }

  // Hide author-only Boost/Promote banner and Impressions/View analytics bar on your own posts.
  if (settings.hideAuthorTools) {
    const boostBanner = findBoostBanner(postEl);
    if (boostBanner) {
      const prev = boostBanner.previousElementSibling;
      let next = boostBanner.nextElementSibling;
      if (prev instanceof HTMLElement && isEmptyDividerElement(prev)) {
        applyImportant(prev, "display", "none");
      }
      applyImportant(boostBanner, "display", "none");
      if (next instanceof HTMLElement && isEmptyDividerElement(next)) {
        const afterDivider = next.nextElementSibling;
        applyImportant(next, "display", "none");
        next = afterDivider;
      }
      if (next instanceof HTMLElement && typeof window.getComputedStyle === "function") {
        const postPadTop = parseFloat(window.getComputedStyle(postEl).paddingTop || "0");
        const nextPadTop = parseFloat(window.getComputedStyle(next).paddingTop || "0");
        if (postPadTop < 8 && nextPadTop < 8) {
          applyImportant(next, "padding-top", "12px");
        }
      }
    }

    const analyticsBar = findAnalyticsBar(postEl);
    if (analyticsBar) {
      const prev = analyticsBar.previousElementSibling;
      if (prev instanceof HTMLElement && isEmptyDividerElement(prev)) {
        applyImportant(prev, "display", "none");
      }
      applyImportant(analyticsBar, "display", "none");
    }
  }

  // Hide action bar (and adjacent divider + open comment section) so card collapses cleanly.
  if (settings.hideActionBar) {
    const actionBar = findActionBar(postEl);
    if (actionBar) {
      const prev = actionBar.previousElementSibling;
      if (prev instanceof HTMLElement && isEmptyDividerElement(prev)) {
        applyImportant(prev, "display", "none");
      }
      for (const commentSection of findCommentSectionsAfterActionBar(actionBar, postEl)) {
        applyImportant(commentSection, "display", "none");
      }
      applyImportant(actionBar, "display", "none");
    }
  }

  // Optional: hide social reaction / comment count row.
  if (settings.hideSocialCounts) {
    const countsRow = findSocialCountsRow(postEl);
    if (countsRow) {
      const prev = countsRow.previousElementSibling;
      if (prev instanceof HTMLElement && isEmptyDividerElement(prev)) {
        applyImportant(prev, "display", "none");
      }
      applyImportant(countsRow, "display", "none");
    }
  }

  // Optional: hide header buttons (+ Follow, ..., x) without shifting author layout.
  if (settings.hideHeaderControls) {
    for (const ctrl of findHeaderControls(postEl)) {
      applyImportant(ctrl, "opacity", "0");
      applyImportant(ctrl, "visibility", "hidden");
    }
  }

  // Hide our own Shadow DOM host with display: none so `.tab-btn.visible { visibility: visible }`
  // inside its shadow root can never paint during capture.
  if (extensionHost && !extensionHost.contains(postEl)) {
    applyImportant(extensionHost, "display", "none");
  }

  const hiddenOverlays = new Set<HTMLElement>();

  const hideOverlayElement = (el: HTMLElement): boolean => {
    if (hiddenOverlays.has(el)) return false;
    hiddenOverlays.add(el);
    applyImportant(el, "opacity", "0");
    applyImportant(el, "visibility", "hidden");
    applyImportant(el, "pointer-events", "none");
    return true;
  };

  // Hide fixed/sticky page overlays with opacity: 0, visibility: hidden, and pointer-events: none
  // so no descendant with `visibility: visible` can ever show through while preserving sticky layout.
  for (const overlayEl of collectOverlayElements(postEl)) {
    hideOverlayElement(overlayEl);
  }

  // Dynamically probe elements painted on top of postEl at top/bottom bands (catches React-nested
  // sticky headers, mobile/narrow bottom bars, and floating pills that only appear on scroll).
  const hideOccludingOverlays = (): boolean => {
    if (typeof document.elementsFromPoint !== "function") {
      return false;
    }
    const rect = postEl.getBoundingClientRect();
    const vpW = window.innerWidth;
    const vpH = window.innerHeight;
    if (rect.width <= 0 || rect.height <= 0 || rect.bottom <= 0 || rect.top >= vpH) {
      return false;
    }

    const xs = [rect.left + 20, rect.left + rect.width / 2, rect.right - 20]
      .map((x) => Math.max(1, Math.min(vpW - 1, Math.round(x))))
      .filter((x, idx, arr) => arr.indexOf(x) === idx);

    const ys = [
      4,
      24,
      48,
      Math.max(4, Math.round(rect.top + 8)),
      vpH - 8,
      vpH - 36,
      Math.min(vpH - 4, Math.round(rect.bottom - 8)),
    ]
      .filter((y) => y >= 1 && y <= vpH - 1 && y >= rect.top && y <= rect.bottom)
      .filter((y, idx, arr) => arr.indexOf(y) === idx);

    let hidAny = false;
    for (const y of ys) {
      for (const x of xs) {
        const stack = document.elementsFromPoint(x, y);
        const postIdx = stack.findIndex((el) => el === postEl || postEl.contains(el));
        if (postIdx <= 0) continue;

        for (let i = 0; i < postIdx; i++) {
          const rawEl = stack[i];
          if (!(rawEl instanceof HTMLElement)) continue;
          if (rawEl === document.documentElement || rawEl === document.body) continue;
          if (rawEl === extensionHost || extensionHost?.contains(rawEl)) continue;
          if (rawEl.contains(postEl)) continue;

          // Climb to outermost fixed/sticky ancestor (or highest positioned overlay not containing postEl).
          let target: HTMLElement = rawEl;
          let probe: HTMLElement | null = rawEl;
          let bestAbs: HTMLElement | null = null;
          let foundFixed: HTMLElement | null = null;

          while (probe && probe !== document.body && probe !== document.documentElement) {
            if (probe.contains(postEl)) break;
            const style = window.getComputedStyle(probe);
            if (style.position === "fixed" || style.position === "sticky") {
              foundFixed = probe;
            } else if (style.position === "absolute" && style.zIndex !== "auto") {
              bestAbs = probe;
            }
            probe = probe.parentElement;
          }

          target = foundFixed ?? bestAbs ?? rawEl;
          if (hideOverlayElement(target)) {
            hidAny = true;
          }
        }
      }
    }

    return hidAny;
  };

  hideOccludingOverlays();

  // Pause playing videos inside the post for crisp still frames.
  for (const video of Array.from(postEl.querySelectorAll("video"))) {
    if (!video.paused) {
      resumedVideos.push(video);
      video.pause();
    }
  }

  // Disable smooth scrolling during instant scroll-and-stitch.
  if (document.documentElement) {
    applyImportant(document.documentElement, "scroll-behavior", "auto");
  }
  if (scrollContainer && scrollContainer !== document.documentElement) {
    applyImportant(scrollContainer, "scroll-behavior", "auto");
  }

  let restored = false;
  const restore = () => {
    if (restored) return;
    restored = true;
    for (const [el, cssText] of savedStyles.entries()) {
      el.style.cssText = cssText;
    }
    for (const video of resumedVideos) {
      void video.play().catch(() => {});
    }
  };

  return { restore, hideOccludingOverlays };
}
