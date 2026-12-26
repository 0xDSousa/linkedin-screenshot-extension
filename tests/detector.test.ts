import { describe, expect, it } from "vitest";
import {
  extractAuthorName,
  findAuthorAnchorElement,
  findPostElements,
} from "../src/content/detector";

describe("detector", () => {
  it("finds classic data-urn feed posts", () => {
    document.body.innerHTML = `
      <main>
        <div data-urn="urn:li:activity:111" class="feed-shared-update-v2">
          <a href="/in/jane-doe/">Jane Doe</a>
          <p>Hello LinkedIn world!</p>
          <div class="feed-shared-social-action-bar">
            <button>Like</button>
            <button>Comment</button>
            <button>Repost</button>
            <button>Send</button>
          </div>
        </div>
        <div data-urn="urn:li:activity:222" class="feed-shared-update-v2">
          <a href="/company/acme/">Acme Corp</a>
          <p>Second post</p>
          <div class="feed-shared-social-action-bar">
            <button>Like</button>
            <button>Comment</button>
          </div>
        </div>
      </main>
    `;

    const posts = findPostElements(document, { requireVisible: false });
    expect(posts).toHaveLength(2);
    expect(posts[0].getAttribute("data-urn")).toBe("urn:li:activity:111");
    expect(posts[1].getAttribute("data-urn")).toBe("urn:li:activity:222");
  });

  it("finds posts with completely obfuscated class names via structural fallback", () => {
    document.body.innerHTML = `
      <main>
        <div class="x9f619">
          <section class="a1b2c3">
            <div class="hdr">
              <a href="/in/alex-smith/">Alex Smith</a>
            </div>
            <div class="body">
              <p>I like writing clean TypeScript and reading every comment carefully.</p>
            </div>
            <div class="bar-99">
              <button aria-label="React Like">Like</button>
              <button aria-label="Comment">Comment</button>
              <button aria-label="Repost">Repost</button>
              <button aria-label="Send">Send</button>
            </div>
          </section>
          <section class="d4e5f6">
            <div class="hdr">
              <a href="/company/openai/">Example Labs</a>
            </div>
            <div class="body">
              <p>Shipping something cool today.</p>
            </div>
            <div class="bar-88">
              <button aria-label="React Like">Like</button>
              <button aria-label="Comment">Comment</button>
              <button aria-label="Repost">Repost</button>
            </div>
          </section>
        </div>
      </main>
    `;

    const posts = findPostElements(document, { requireVisible: false });
    expect(posts).toHaveLength(2);
    expect(extractAuthorName(posts[0])).toBe("Alex Smith");
    expect(extractAuthorName(posts[1])).toBe("Example Labs");
  });

  it("deduplicates nested repost cards to keep only the outermost card", () => {
    document.body.innerHTML = `
      <main>
        <div data-urn="urn:li:activity:outer">
          <a href="/in/reposter/">Sam Reposter</a>
          <p>Worth reading!</p>
          <div data-urn="urn:li:activity:inner">
            <a href="/in/original/">Original Author</a>
            <p>Original content</p>
          </div>
          <div>
            <button>Like</button>
            <button>Comment</button>
            <button>Repost</button>
            <button>Send</button>
          </div>
        </div>
      </main>
    `;

    const posts = findPostElements(document, { requireVisible: false });
    expect(posts).toHaveLength(1);
    expect(posts[0].getAttribute("data-urn")).toBe("urn:li:activity:outer");
    expect(extractAuthorName(posts[0])).toBe("Sam Reposter");
  });

  it("supports single-post permalink views without data-urn", () => {
    document.body.innerHTML = `
      <main>
        <article class="permalink-card">
          <a href="/in/maria-silva/" aria-label="View Maria Silva's profile">
            <span aria-hidden="true">Maria Silva • 1st</span>
          </a>
          <p>Deep dive into browser rendering performance.</p>
          <div class="actions-row">
            <button>Like</button>
            <button>Comment</button>
            <button>Repost</button>
            <button>Send</button>
          </div>
        </article>
      </main>
    `;

    const posts = findPostElements(document, { requireVisible: false });
    expect(posts).toHaveLength(1);
    expect(extractAuthorName(posts[0])).toBe("Maria Silva");
  });

  it("cleans author suffixes like 'View ... profile' and connection degrees", () => {
    const el = document.createElement("div");
    el.innerHTML = `
      <a href="/in/diogo-sousa/" aria-label="View Diogo Sousa's profile"></a>
    `;
    expect(extractAuthorName(el)).toBe("Diogo Sousa");

    const el2 = document.createElement("div");
    el2.innerHTML = `
      <a href="/in/ana-costa/">
        <span aria-hidden="true">Ana Costa • 2nd</span>
      </a>
    `;
    expect(extractAuthorName(el2)).toBe("Ana Costa");
  });

  it("skips 'Followed by' social-context banner when extracting the real post author", () => {
    const post = document.createElement("div");
    post.innerHTML = `
      <div class="social-top">
        <a href="/in/philip-williams/"><span>Followed by <strong>Philip Williams</strong></span></a>
      </div>
      <hr />
      <div class="author-row">
        <a href="/in/james-cuff/">
          <span aria-hidden="true">James Cuff • 2nd</span>
        </a>
        <span>9h •</span>
      </div>
      <p>Post content here.</p>
    `;
    expect(extractAuthorName(post)).toBe("James Cuff");
  });

  it("findAuthorAnchorElement skips top social-context banner and returns author display name span", () => {
    const post = document.createElement("div");
    post.innerHTML = `
      <div class="social-top">
        <a href="/in/philip-williams/"><span>Followed by <strong>Philip Williams</strong></span></a>
      </div>
      <hr />
      <div class="author-row">
        <a href="/in/james-cuff/"><img src="avatar.jpg" alt="James" /></a>
        <a href="/in/james-cuff/">
          <span id="author-name-span" aria-hidden="true">James Cuff • 2nd</span>
        </a>
        <span>9h •</span>
      </div>
      <p>Post content here.</p>
    `;
    const anchor = findAuthorAnchorElement(post);
    expect(anchor).toBe(post.querySelector("#author-name-span"));
  });

  it("ignores non-post feed widgets (People you may know, Add to your feed, composer)", () => {
    document.body.innerHTML = `
      <main>
        <div role="listitem" componentkey="composer-1">
          <a href="/in/diogo-sousa/"><img src="me.jpg" alt="" /></a>
          <button>Start a post</button>
          <button>Video</button>
          <button>Photo</button>
        </div>
        <div role="listitem" componentkey="pymk-1">
          <h3>People you may know</h3>
          <a href="/in/alice/">Alice</a>
          <button>Connect</button>
          <a href="/in/bob/">Bob</a>
          <button>Connect</button>
        </div>
        <div role="listitem" componentkey="add-to-feed-1">
          <h3>Add to your feed</h3>
          <a href="/company/acme/">Acme Corp</a>
          <button>+ Follow</button>
        </div>
        <div role="listitem" componentkey="jobs-widget-1">
          <h3>Jobs recommended for you</h3>
          <a href="/company/globex/">Globex</a>
          <p>Staff Engineer · Remote</p>
        </div>
      </main>
    `;

    expect(findPostElements(document, { requireVisible: false })).toEqual([]);
  });
});
