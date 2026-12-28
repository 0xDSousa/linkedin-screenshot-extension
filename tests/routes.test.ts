import { describe, expect, it } from "vitest";
import { isSupportedPostPage } from "../src/content/routes";

describe("isSupportedPostPage", () => {
  it.each([
    "/",
    "/feed",
    "/feed/",
    "/feed/update/urn:li:activity:1234567890/",
    "/posts/diogo-sousa_engineering-activity-123456",
    "/posts/jane-doe_typescript-ugcPost-999/",
    "/in/diogo-sousa/recent-activity",
    "/in/diogo-sousa/recent-activity/all/",
    "/in/diogo-sousa/recent-activity/shares/",
    "/company/acme/posts",
    "/company/acme/posts/?feedView=all",
    "/school/mit/posts/",
    "/groups/123456/",
    "/groups/typescript-devs/feed",
    "/search/results/content",
    "/search/results/content/",
    "/FEED/",
  ])("allows supported post route: %s", (pathname) => {
    const cleanPath = pathname.split("?")[0];
    expect(isSupportedPostPage(cleanPath)).toBe(true);
  });

  it.each([
    "/jobs",
    "/jobs/",
    "/jobs/view/1234567890/",
    "/messaging",
    "/messaging/thread/2-abc/",
    "/notifications/",
    "/mynetwork/",
    "/mynetwork/grow/",
    "/settings/",
    "/mypreferences/d/categories/account",
    "/learning/",
    "/in/diogo-sousa/",
    "/in/diogo-sousa/details/experience/",
    "/company/acme/",
    "/company/acme/about/",
    "/company/acme/jobs/",
    "/school/mit/",
    "/groups",
    "/groups/",
    "/search/results/people/",
    "/search/results/jobs/",
    "/search/results/companies/",
    "/pulse/some-article-slug/",
    "/sales/home",
  ])("blocks non-post route: %s", (pathname) => {
    expect(isSupportedPostPage(pathname)).toBe(false);
  });
});
