const STRONG_POST_SELECTORS = [
  '[data-urn^="urn:li:activity:"]',
  '[data-urn^="urn:li:aggregate:"]',
  '[data-urn^="urn:li:ugcPost:"]',
  '[data-id^="urn:li:activity:"]',
  '[data-id^="urn:li:aggregate:"]',
  '[data-id^="urn:li:ugcPost:"]',
  '[data-view-name="feed-full-update"]',
].join(",");

const GENERIC_LISTITEM_SELECTOR = 'main [role="listitem"][componentkey]';
const LAYER1_SELECTORS = `${STRONG_POST_SELECTORS},${GENERIC_LISTITEM_SELECTOR}`;

function isComposerBox(el: Element): boolean {
  const buttons = Array.from(el.querySelectorAll('button, [role="button"]'));
  return buttons.some((b) => /^start a post\b/i.test((b.textContent ?? "").trim()));
}

const ACTION_KINDS = [
  { kind: "like", re: /\b(like|react|celebrate|support|love|insightful|funny)\b/i },
  { kind: "comment", re: /\bcomment\b/i },
  { kind: "repost", re: /\b(repost|share)\b/i },
  { kind: "send", re: /\bsend\b/i },
] as const;

type ActionKind = (typeof ACTION_KINDS)[number]["kind"];

const MAX_ACTION_LABEL_LEN = 40;
const AUTHOR_LINK_SELECTOR = 'a[href*="/in/"], a[href*="/company/"], a[href*="/school/"]';

export function matchActionKind(el: Element): ActionKind | null {
  const aria = (el.getAttribute("aria-label") ?? "").trim();
  const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();

  // Check aria-label first, then short visible text so prose mentioning "like"/"comment" is never matched.
  const candidates = [aria, text].filter((s) => s.length > 0 && s.length <= MAX_ACTION_LABEL_LEN);

  for (const label of candidates) {
    // Exclude "123 comments" / "View comments" / "45 reposts" / "10 reactions" counts buttons.
    if (/^\d[\d,.\s]*(likes?|reactions?|comments?|reposts?|shares?)\b/i.test(label)) {
      continue;
    }
    if (/^view\b/i.test(label) || /\b(count|list)\b/i.test(label)) {
      continue;
    }
    if (/\bcomment box\b/i.test(label)) {
      continue;
    }

    for (const { kind, re } of ACTION_KINDS) {
      if (re.test(label)) {
        // Require the label to start with the verb or "React ..." / "Undo ..." / "Remove ..."
        // so longer button labels like "Learn more about comments" don't false-positive.
        if (
          label.length <= 24 ||
          /^(react|like|comment|repost|send|share|undo|remove|open|give)\b/i.test(label)
        ) {
          return kind;
        }
      }
    }
  }

  return null;
}

function getButtonElements(root: Element): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>('button, [role="button"]'));
}

function hasAuthorLink(el: Element): boolean {
  return el.querySelector(AUTHOR_LINK_SELECTOR) !== null;
}

function countActionBarsInSubtree(container: Element): number {
  const buttons = getButtonElements(container);
  const byParent = new Map<Element, Set<ActionKind>>();

  for (const btn of buttons) {
    const kind = matchActionKind(btn);
    if (!kind) continue;
    // Walk up 2 levels to group buttons that each sit inside a small wrapper div.
    const groupParent = btn.parentElement?.parentElement ?? btn.parentElement;
    if (!groupParent) continue;
    let set = byParent.get(groupParent);
    if (!set) {
      set = new Set<ActionKind>();
      byParent.set(groupParent, set);
    }
    set.add(kind);
  }

  // Merge nested groups that belong to the same bar.
  const barRoots: Element[] = [];
  for (const [el, kinds] of byParent.entries()) {
    if (kinds.size >= 2) {
      barRoots.push(el);
    }
  }

  const deduped = barRoots.filter(
    (el) => !barRoots.some((other) => other !== el && el.contains(other))
  );
  return deduped.length;
}

/**
 * Finds the lowest common ancestor of a set of elements.
 */
export function lowestCommonAncestor(elements: Element[], stopAt: Element): Element | null {
  if (elements.length === 0) return null;
  let current: Element | null = elements[0];
  while (current && stopAt.contains(current)) {
    const candidate = current;
    if (elements.every((el) => candidate.contains(el))) {
      return candidate;
    }
    if (current === stopAt) break;
    current = current.parentElement;
  }
  return null;
}

/**
 * Layer 2 structural fallback: detects action bars (Like/Comment/Repost/Send)
 * without relying on CSS class names, then walks up to the enclosing single-post card.
 */
function findPostsByStructure(scope: Element): HTMLElement[] {
  const buttons = getButtonElements(scope);
  const candidatesByKind = new Map<HTMLElement, ActionKind>();

  for (const btn of buttons) {
    const kind = matchActionKind(btn);
    if (kind) {
      candidatesByKind.set(btn, kind);
    }
  }

  // Group action buttons by nearest ancestor (depth up to 4) holding >= 2 distinct kinds.
  const barCandidates = new Set<HTMLElement>();
  for (const btn of candidatesByKind.keys()) {
    let anc: HTMLElement | null = btn.parentElement;
    for (let depth = 0; depth < 4 && anc && anc !== scope; depth++) {
      const kinds = new Set<ActionKind>();
      for (const [otherBtn, kind] of candidatesByKind.entries()) {
        if (anc.contains(otherBtn)) {
          kinds.add(kind);
        }
      }
      if (kinds.size >= 2 && !hasAuthorLink(anc)) {
        barCandidates.add(anc);
        break;
      }
      anc = anc.parentElement;
    }
  }

  const posts: HTMLElement[] = [];
  for (const bar of barCandidates) {
    let current: HTMLElement | null = bar.parentElement;
    let bestCard: HTMLElement | null = null;

    while (
      current &&
      current !== scope &&
      current.tagName !== "BODY" &&
      current.tagName !== "MAIN"
    ) {
      if (current.getAttribute("role") === "main") break;

      const barCount = countActionBarsInSubtree(current);
      if (barCount > 1) break;

      if (hasAuthorLink(current)) {
        bestCard = current;
        // Keep walking slightly higher only if the parent is a thin single-post wrapper
        // (common for cards with border/background on the outer container).
        const parentEl: HTMLElement | null = current.parentElement;
        if (
          !parentEl ||
          parentEl === scope ||
          parentEl.tagName === "MAIN" ||
          parentEl.getAttribute("role") === "main" ||
          parentEl.tagName === "BODY"
        ) {
          break;
        }
        if (countActionBarsInSubtree(parentEl) > 1) {
          break;
        }
        // Stop once we reach a direct child of a feed list container (sibling cards).
        if (parentEl.children.length > 1) {
          const siblingsWithAuthor = Array.from(parentEl.children).filter(
            (child) => child !== current && hasAuthorLink(child)
          );
          if (siblingsWithAuthor.length > 0) {
            break;
          }
        }
      }

      current = current.parentElement;
    }

    if (bestCard) {
      posts.push(bestCard);
    }
  }

  return posts;
}

function parseAlpha(color: string): number {
  const match = color.match(/rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+(?:\s*,\s*([\d.]+))?\s*\)/i);
  if (!match) return color === "transparent" ? 0 : 1;
  return match[1] === undefined ? 1 : parseFloat(match[1]);
}

function hasCardVisualStyling(el: HTMLElement): boolean {
  if (typeof window === "undefined" || typeof window.getComputedStyle !== "function") {
    return false;
  }
  const style = window.getComputedStyle(el);
  const radius = parseFloat(style.borderTopLeftRadius || "0");
  const bgAlpha = parseAlpha(style.backgroundColor || "transparent");
  const hasBorder =
    parseFloat(style.borderTopWidth || "0") > 0 && parseAlpha(style.borderTopColor || "") > 0;
  return radius >= 4 && (bgAlpha > 0.1 || hasBorder);
}

function normalizeToCardRoot(el: HTMLElement): HTMLElement {
  // If the matched element itself already looks like a card, keep it.
  if (hasCardVisualStyling(el)) return el;

  // Otherwise check up to 2 direct child wrappers for the visual rounded card.
  let probe: HTMLElement | null = el;
  for (let depth = 0; depth < 2 && probe; depth++) {
    const childElements: HTMLElement[] = Array.from(probe.children).filter(
      (c): c is HTMLElement => c instanceof HTMLElement
    );
    if (childElements.length === 1) {
      const only: HTMLElement = childElements[0];
      if (hasCardVisualStyling(only) && hasAuthorLink(only)) {
        return only;
      }
      probe = only;
    } else {
      break;
    }
  }

  return el;
}

/**
 * Removes nested post candidates (e.g. reposts embedding an inner post card)
 * so only the outermost post card is kept.
 */
function deduplicateOutermost(elements: HTMLElement[]): HTMLElement[] {
  const unique = Array.from(new Set(elements));
  return unique.filter((el) => !unique.some((other) => other !== el && other.contains(el)));
}

export interface FindPostsOptions {
  requireVisible?: boolean;
}

export function findPostElements(
  root: Document | HTMLElement = document,
  options: FindPostsOptions = {}
): HTMLElement[] {
  const requireVisible = options.requireVisible ?? true;
  const scope: Element =
    root instanceof Document ? (root.querySelector('main, [role="main"]') ?? root.body) : root;

  // Layer 1: separate strong post attributes from generic feed list items.
  // Generic listitem cards require BOTH an action bar AND an author link so widgets like
  // "People you may know", "Add to your feed", or the "Start a post" composer never match.
  const strongMatches = Array.from(
    scope.querySelectorAll<HTMLElement>(STRONG_POST_SELECTORS)
  ).filter((el) => (hasAuthorLink(el) || countActionBarsInSubtree(el) >= 1) && !isComposerBox(el));
  const genericMatches = Array.from(
    scope.querySelectorAll<HTMLElement>(GENERIC_LISTITEM_SELECTOR)
  ).filter((el) => hasAuthorLink(el) && countActionBarsInSubtree(el) >= 1 && !isComposerBox(el));
  const layer1Raw = Array.from(new Set([...strongMatches, ...genericMatches]));

  let candidates: HTMLElement[];
  if (layer1Raw.length > 0) {
    candidates = layer1Raw.map(normalizeToCardRoot);
    // Also run structural fallback for any additional posts not matched by Layer 1 (e.g. mixed SDUI views).
    const structural = findPostsByStructure(scope).filter(
      (s) => !candidates.some((c) => c === s || c.contains(s) || s.contains(c))
    );
    candidates.push(...structural);
  } else {
    candidates = findPostsByStructure(scope).map(normalizeToCardRoot);
  }

  const outerOnly = deduplicateOutermost(candidates);

  if (!requireVisible) {
    return outerOnly;
  }

  return outerOnly.filter((el) => {
    const rect = el.getBoundingClientRect();
    return rect.width >= 200 && rect.height >= 80;
  });
}

export function findEnclosingPost(
  target: EventTarget | null,
  knownPosts?: Set<HTMLElement>
): HTMLElement | null {
  if (!(target instanceof Node)) return null;

  let node: Node | null = target;
  while (node) {
    if (node instanceof HTMLElement) {
      if (knownPosts?.has(node)) {
        return node;
      }
      if (!knownPosts && node.matches(LAYER1_SELECTORS)) {
        return normalizeToCardRoot(node);
      }
    }
    node = node.parentElement;
  }

  return null;
}

const SOCIAL_CONTEXT_PREFIX_RE =
  /^(?:followed by\b.+|based on your\b.+|because you\b.+|suggested(?:\s+for\s+you)?|from your network|recommended for you|popular on linkedin|featured|trending|promoted|.+?\s+and\s+\d+\s+other\s+connections?\s+follow\b.+|.+?\s+(?:likes?|liked|loves?|loved|celebrates?|celebrated|supports?|supported|finds?\s+this\s+(?:insightful|funny)|found\s+this\s+(?:insightful|funny)|commented\s+on|reposted|shared|reacted\s+to)\s+this|.+?\s+and\s+\d+\s+others?\s+(?:like|liked|love|loved|celebrate|celebrated|support|supported|commented(?:\s+on)?|reposted|reacted(?:\s+to)?|follow|followed)(?:\s+this)?)$/i;

const AUTHOR_TIMESTAMP_RE = /\b(?:now|\d+\s*(?:m|min|h|hr|d|day|w|wk|mo|yr)s?)\s*[•·]/i;

function isInsideSocialContextBanner(link: Element, postEl: HTMLElement): boolean {
  let anc: Element | null = link.parentElement;
  for (let depth = 0; depth < 3 && anc && anc !== postEl; depth++) {
    const text = (anc.textContent ?? "").replace(/\s+/g, " ").trim();
    if (text.length > 120 || AUTHOR_TIMESTAMP_RE.test(text)) {
      return false;
    }
    if (SOCIAL_CONTEXT_PREFIX_RE.test(text)) {
      return true;
    }
    anc = anc.parentElement;
  }
  return false;
}

/**
 * Finds the visible element displaying the post author's name (skipping any top
 * social-context banner and avatar-only image links) for vertical side-tab alignment.
 */
export function findAuthorAnchorElement(
  postEl: HTMLElement,
  excludeEl?: Element | null
): HTMLElement | null {
  const links = Array.from(postEl.querySelectorAll<HTMLAnchorElement>(AUTHOR_LINK_SELECTOR));

  for (const link of links) {
    if (excludeEl?.contains(link)) continue;
    if (isInsideSocialContextBanner(link, postEl)) continue;

    const ariaHiddenSpans = Array.from(
      link.querySelectorAll<HTMLElement>('span[aria-hidden="true"]')
    );
    for (const span of ariaHiddenSpans) {
      if (cleanAuthorText(span.textContent ?? "")) {
        return span;
      }
    }

    if (cleanAuthorText(link.textContent ?? "")) {
      return link;
    }
  }

  return null;
}

/**
 * Extracts a clean author display name from a LinkedIn post card.
 */
export function extractAuthorName(postEl: HTMLElement, excludeEl?: Element | null): string | null {
  const links = Array.from(postEl.querySelectorAll<HTMLAnchorElement>(AUTHOR_LINK_SELECTOR));

  for (const link of links) {
    if (excludeEl?.contains(link)) continue;
    if (isInsideSocialContextBanner(link, postEl)) continue;

    // Prefer an explicit visible name element or clean text over avatar-only links.
    const ariaHiddenSpans = Array.from(link.querySelectorAll('span[aria-hidden="true"]'));
    let raw = "";
    if (ariaHiddenSpans.length > 0) {
      raw = ariaHiddenSpans[0].textContent ?? "";
    } else {
      raw = link.textContent ?? "";
    }

    const cleaned = cleanAuthorText(raw);
    if (cleaned) {
      return cleaned;
    }

    const ariaLabel = link.getAttribute("aria-label") ?? "";
    const fromAria = cleanAuthorText(
      ariaLabel
        .replace(/^view\s+/i, "")
        .replace(/['’]s\s+(profile|company page|page).*$/i, "")
        .replace(/\s+profile$/i, "")
    );
    if (fromAria) {
      return fromAria;
    }
  }

  return null;
}

function cleanAuthorText(raw: string): string | null {
  const firstLine = raw
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .find((line) => line.length > 0);

  if (!firstLine) return null;

  let cleaned = firstLine
    .replace(/^view\s+/i, "")
    .replace(/['’]s\s+(profile|company page|page).*$/i, "")
    .replace(/\s*[•·|]\s*(1st|2nd|3rd\+?|following|promoted|you).*$/i, "")
    .replace(/\s*\b(verified|premium)\b\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim();

  // Ignore generic UI strings or lone numbers/initials.
  if (
    cleaned.length < 2 ||
    /^(follow|following|connect|message|more|like|comment|repost|send|see more)$/i.test(cleaned)
  ) {
    return null;
  }

  // Cap overly long text (in case a whole header block was wrapped in an anchor).
  if (cleaned.length > 60) {
    cleaned = cleaned.slice(0, 60).trim();
  }

  return cleaned || null;
}
