import type { SliceSpec, TabSide } from "./types";

export interface RectLike {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface ClipBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface TabPosition {
  left: number;
  top: number;
  inside: boolean;
  visible: boolean;
}

/**
 * Computes a scroll target to bring a single-viewport post cleanly into view.
 * Returns null if the post is already fully visible with the given margin.
 */
export function computeSingleScrollTarget(
  rect: Pick<RectLike, "top" | "bottom">,
  currentScrollTop: number,
  viewportHeight: number,
  maxScrollTop: number,
  margin = 8,
  clipTop = 0,
  clipBottom = viewportHeight
): number | null {
  if (rect.top >= clipTop + margin && rect.bottom <= clipBottom - margin) {
    return null;
  }

  let target: number;
  if (rect.top < clipTop + margin) {
    target = currentScrollTop + rect.top - (clipTop + margin);
  } else {
    target = currentScrollTop + (rect.bottom - (clipBottom - margin));
  }

  const clamped = Math.max(0, Math.min(maxScrollTop, target));
  return Math.abs(clamped - currentScrollTop) < 1 ? null : clamped;
}

/**
 * Computes the next scroll position so the uncaptured top edge of a tall post
 * aligns near `marginTop` pixels from the top of the viewport.
 */
export function computeNextSliceScroll(
  rectTop: number,
  capturedHeight: number,
  currentScrollTop: number,
  maxScrollTop: number,
  marginTop = 8
): number {
  const desiredTop = currentScrollTop + rectTop + capturedHeight - marginTop;
  return Math.max(0, Math.min(maxScrollTop, desiredTop));
}

/**
 * Computes the visible slice rectangle to crop out of the current viewport capture
 * for a (possibly tall) post. Returns null when no forward progress can be made.
 */
export function computeSliceGeometry(
  rect: RectLike,
  capturedHeight: number,
  postHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  clipBounds?: ClipBounds
): { slice: SliceSpec; nextCapturedHeight: number } | null {
  const remaining = postHeight - capturedHeight;
  if (remaining <= 0.5) {
    return null;
  }

  const minLeft = clipBounds ? Math.max(0, clipBounds.left) : 0;
  const maxRight = clipBounds ? Math.min(viewportWidth, clipBounds.right) : viewportWidth;
  const minTop = clipBounds ? Math.max(0, clipBounds.top) : 0;
  const maxBottom = clipBounds ? Math.min(viewportHeight, clipBounds.bottom) : viewportHeight;

  // Document-relative y of the uncaptured portion inside the effective visible bounds.
  const sliceTopInViewport = rect.top + capturedHeight;
  const sliceBottomInViewport = Math.min(rect.top + postHeight, maxBottom);

  const clampedTop = Math.max(minTop, sliceTopInViewport);
  const clampedBottom = Math.min(maxBottom, sliceBottomInViewport);
  const rawHeight = clampedBottom - clampedTop;

  if (rawHeight <= 0.5) {
    return null;
  }

  // Clamp horizontal bounds to the effective visible bounds.
  const clampedLeft = Math.max(minLeft, rect.left);
  const clampedRight = Math.min(maxRight, rect.right);
  const rawWidth = clampedRight - clampedLeft;

  if (rawWidth <= 0.5) {
    return null;
  }

  // Guard against overshooting total postHeight due to subpixel rounding.
  const sliceHeight = Math.min(rawHeight, remaining);

  // If the top of the slice was above the viewport (e.g. bottom-of-page clamp),
  // place it at its exact offset relative to the post top.
  const destY = clampedTop - rect.top;

  const slice: SliceSpec = {
    srcX: clampedLeft,
    srcY: clampedTop,
    srcWidth: rawWidth,
    srcHeight: sliceHeight,
    destY,
    viewportWidth,
    viewportHeight,
  };

  const nextCapturedHeight = Math.max(capturedHeight, destY + sliceHeight);
  return { slice, nextCapturedHeight };
}

/**
 * Positions the slim side-tab button flush against the outer edge of a post card,
 * falling back to an inset corner placement when there isn't enough gutter room.
 */
export function computeTabPosition(
  postRect: RectLike,
  viewportWidth: number,
  viewportHeight: number,
  side: TabSide,
  tabWidth = 28,
  tabHeight = 36,
  anchorCenterY: number | null = null
): TabPosition {
  const isVisible =
    postRect.bottom > 24 &&
    postRect.top < viewportHeight - 24 &&
    postRect.width > 0 &&
    postRect.height > 0;

  if (!isVisible) {
    return { left: -9999, top: -9999, inside: false, visible: false };
  }

  const gutterMargin = 4;
  const insetOffset = 8;

  let left: number;
  let inside = false;

  if (side === "right") {
    const outsideLeft = postRect.right;
    if (outsideLeft + tabWidth + gutterMargin <= viewportWidth) {
      left = outsideLeft;
    } else {
      left = Math.min(
        viewportWidth - tabWidth - gutterMargin,
        postRect.right - tabWidth - insetOffset
      );
      inside = true;
    }
  } else {
    const outsideLeft = postRect.left - tabWidth;
    if (outsideLeft >= gutterMargin) {
      left = outsideLeft;
    } else {
      left = Math.max(gutterMargin, postRect.left + insetOffset);
      inside = true;
    }
  }

  // Align vertically with the post author's name when available; otherwise sit slightly below the top edge.
  let preferredTop = postRect.top + 24;
  if (
    typeof anchorCenterY === "number" &&
    Number.isFinite(anchorCenterY) &&
    anchorCenterY >= postRect.top &&
    anchorCenterY <= postRect.bottom
  ) {
    preferredTop = Math.max(postRect.top + 16, anchorCenterY - tabHeight / 2);
  }
  const minViewportTop = 64; // stay clear of LinkedIn's top nav bar when scrolled past the card header
  const maxTopInsidePost = postRect.bottom - tabHeight - 8;

  let top = Math.max(preferredTop, minViewportTop);
  top = Math.min(top, maxTopInsidePost);
  top = Math.max(4, Math.min(viewportHeight - tabHeight - 4, top));

  return {
    left: Math.round(left),
    top: Math.round(top),
    inside,
    visible: true,
  };
}

/**
 * Returns true when the pointer is within the sticky hover corridor connecting
 * the active post card and its floating side-tab button, so brief drifts into
 * the gutter don't dismiss the button.
 */
export function isPointerInStickyZone(
  clientX: number,
  clientY: number,
  postRect: RectLike,
  tabRect: RectLike | null,
  side: TabSide
): boolean {
  const padRight = side === "right" ? 64 : 16;
  const padLeft = side === "left" ? 64 : 16;
  const padY = 16;

  if (
    clientX >= postRect.left - padLeft &&
    clientX <= postRect.right + padRight &&
    clientY >= postRect.top - padY &&
    clientY <= postRect.bottom + padY
  ) {
    return true;
  }

  if (tabRect && tabRect.width > 0 && tabRect.height > 0) {
    const tabPad = 24;
    if (
      clientX >= tabRect.left - tabPad &&
      clientX <= tabRect.right + tabPad &&
      clientY >= tabRect.top - tabPad &&
      clientY <= tabRect.bottom + tabPad
    ) {
      return true;
    }
  }

  return false;
}
