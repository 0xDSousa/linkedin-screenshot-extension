/**
 * Returns true only for LinkedIn routes where feed posts or post permalinks render.
 * Prevents the side-tab overlay from activating on Jobs, Messaging, Notifications,
 * Settings, Learning, main Profile overview, Company About, etc.
 */
export function isSupportedPostPage(pathname: string): boolean {
  const normalized = pathname.toLowerCase().replace(/\/+$/, "") || "/";

  if (normalized === "/") {
    return true;
  }

  // Home feed and /feed/update/... permalinks.
  if (normalized === "/feed" || normalized.startsWith("/feed/")) {
    return true;
  }

  // Single-post permalinks.
  if (normalized.startsWith("/posts/")) {
    return true;
  }

  // Profile recent activity feeds: /in/<slug>/recent-activity/...
  if (/^\/in\/[^/]+\/recent-activity(?:\/.*)?$/.test(normalized)) {
    return true;
  }

  // Company / school posts tabs: /company/<slug>/posts/...
  if (/^\/(?:company|school)\/[^/]+\/posts(?:\/.*)?$/.test(normalized)) {
    return true;
  }

  // Specific group feed: /groups/<id>/... (exclude /groups directory page).
  if (/^\/groups\/[^/]+(?:\/.*)?$/.test(normalized)) {
    return true;
  }

  // Content search results: /search/results/content/...
  if (
    normalized === "/search/results/content" ||
    normalized.startsWith("/search/results/content/")
  ) {
    return true;
  }

  return false;
}
