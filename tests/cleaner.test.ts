import { describe, expect, it } from "vitest";
import {
  findActionBar,
  findAnalyticsBar,
  findBoostBanner,
  findSocialContextHeader,
  findSocialCountsRow,
  prepareForCapture,
} from "../src/content/cleaner";
import { DEFAULT_SETTINGS } from "../src/shared/types";

describe("cleaner", () => {
  it("hides classic action bar, preceding hr, and comment box while preserving body copy", async () => {
    document.body.innerHTML = `
      <header id="global-nav" style="position: fixed;">Nav</header>
      <main>
        <div data-urn="urn:li:activity:1" id="post">
          <a href="/in/jane/">Jane Doe</a>
          <p id="body-text">I really like this approach — leave a comment with your thoughts!</p>
          <div class="social-details-social-counts" id="counts">42 reactions • 8 comments</div>
          <hr id="divider" />
          <div class="feed-shared-social-action-bar" id="bar">
            <button>Like</button>
            <button>Comment</button>
            <button>Repost</button>
            <button>Send</button>
          </div>
          <div class="comments-comment-box" id="comment-box">
            <textarea placeholder="Add a comment..."></textarea>
          </div>
        </div>
      </main>
    `;

    const post = document.getElementById("post")!;
    const nav = document.getElementById("global-nav")!;
    const bar = document.getElementById("bar")!;
    const divider = document.getElementById("divider")!;
    const commentBox = document.getElementById("comment-box")!;
    const bodyText = document.getElementById("body-text")!;
    const counts = document.getElementById("counts")!;

    expect(findActionBar(post)).toBe(bar);
    expect(findSocialCountsRow(post)).toBe(counts);

    const prep = await prepareForCapture(post, {
      ...DEFAULT_SETTINGS,
      hideActionBar: true,
      hideSocialCounts: false,
    });

    expect(bar.style.display).toBe("none");
    expect(divider.style.display).toBe("none");
    expect(commentBox.style.display).toBe("none");
    expect(nav.style.opacity).toBe("0");
    expect(nav.style.visibility).toBe("hidden");
    expect(bodyText.style.display).toBe("");
    expect(counts.style.display).toBe("");

    prep.restore();

    expect(bar.style.display).toBe("");
    expect(divider.style.display).toBe("");
    expect(commentBox.style.display).toBe("");
    expect(nav.style.opacity).toBe("");
    expect(nav.style.visibility).toBe("");
  });

  it("finds and hides action bar with obfuscated class names without touching prose", async () => {
    document.body.innerHTML = `
      <main>
        <div id="post">
          <div class="hdr"><a href="/in/bob/">Bob Lee</a></div>
          <div class="copy" id="copy">
            People like to comment and repost great tips, or send them to a teammate.
          </div>
          <hr id="hr" />
          <div class="z9x8c7" id="obf-bar">
            <button aria-label="React Like"><span>Like</span></button>
            <button aria-label="Comment"><span>Comment</span></button>
            <button aria-label="Repost"><span>Repost</span></button>
            <button aria-label="Send"><span>Send</span></button>
          </div>
        </div>
      </main>
    `;

    const post = document.getElementById("post")!;
    const bar = document.getElementById("obf-bar")!;
    const copy = document.getElementById("copy")!;

    expect(findActionBar(post)).toBe(bar);

    const prep = await prepareForCapture(post, DEFAULT_SETTINGS);
    expect(bar.style.display).toBe("none");
    expect(copy.style.display).toBe("");
    expect(copy.style.visibility).toBe("");

    prep.restore();
    expect(bar.style.display).toBe("");
  });

  it("hides extension host and restores inline styles verbatim", async () => {
    document.body.innerHTML = `
      <div id="ext-host" style="pointer-events: none;"></div>
      <div id="post">
        <a href="/in/kate/">Kate</a>
        <div id="bar" style="opacity: 0.9;">
          <button>Like</button>
          <button>Comment</button>
          <button>Repost</button>
        </div>
      </div>
    `;

    const post = document.getElementById("post")!;
    const bar = document.getElementById("bar")!;
    const extHost = document.getElementById("ext-host")!;

    const prep = await prepareForCapture(post, DEFAULT_SETTINGS, extHost);
    expect(extHost.style.display).toBe("none");
    expect(bar.style.display).toBe("none");

    prep.restore();
    expect(extHost.style.display).toBe("");
    expect(extHost.style.pointerEvents).toBe("none");
    expect(bar.style.display).toBe("");
    expect(bar.style.opacity).toBe("0.9");
  });

  it("hides social counts row and header controls when enabled", async () => {
    document.body.innerHTML = `
      <div id="post">
        <div class="header">
          <a href="/in/leo/">Leo</a>
          <button id="follow">+ Follow</button>
          <button id="menu" aria-label="Open control menu">...</button>
          <button id="dismiss" aria-label="Dismiss post">x</button>
        </div>
        <p id="text">Great read.</p>
        <div id="counts">128 reactions • 14 comments</div>
        <div id="bar">
          <button>Like</button>
          <button>Comment</button>
        </div>
      </div>
    `;

    const post = document.getElementById("post")!;
    const prep = await prepareForCapture(post, {
      ...DEFAULT_SETTINGS,
      hideActionBar: true,
      hideSocialCounts: true,
      hideHeaderControls: true,
    });

    expect(document.getElementById("counts")!.style.display).toBe("none");
    expect(document.getElementById("bar")!.style.display).toBe("none");
    expect(document.getElementById("follow")!.style.opacity).toBe("0");
    expect(document.getElementById("follow")!.style.visibility).toBe("hidden");
    expect(document.getElementById("menu")!.style.opacity).toBe("0");
    expect(document.getElementById("menu")!.style.visibility).toBe("hidden");
    expect(document.getElementById("dismiss")!.style.opacity).toBe("0");
    expect(document.getElementById("dismiss")!.style.visibility).toBe("hidden");
    expect(document.getElementById("text")!.style.visibility).toBe("");

    prep.restore();
    expect(document.getElementById("counts")!.style.display).toBe("");
    expect(document.getElementById("follow")!.style.opacity).toBe("");
    expect(document.getElementById("follow")!.style.visibility).toBe("");
  });

  it("finds obfuscated action bar with reaction picker even when comments with Like buttons appear below", async () => {
    document.body.innerHTML = `
      <main>
        <div id="post">
          <div class="hdr"><a href="/in/author/">Jane Author</a></div>
          <p id="post-body">Here is a real post body discussing great engineering practices.</p>
          <div class="action-bar-x" id="main-bar">
            <div class="react-wrap">
              <button aria-label="React Like">Like</button>
              <button aria-label="Celebrate">Celebrate</button>
              <button aria-label="Support">Support</button>
              <button aria-label="Love">Love</button>
              <button aria-label="Insightful">Insightful</button>
              <button aria-label="Funny">Funny</button>
            </div>
            <button aria-label="Comment">Comment</button>
            <button aria-label="Repost">Repost</button>
            <button aria-label="Send">Send</button>
          </div>
          <div class="comments-wrap" id="comments-list">
            <div class="comment-item">
              <a href="/in/commenter-1/">Bob Commenter</a>
              <p>Totally agree with this!</p>
              <button aria-label="Like comment">Like</button>
              <button aria-label="Reply to comment">Reply</button>
            </div>
            <div class="comment-item">
              <a href="/in/commenter-2/">Alice Commenter</a>
              <p>Nice breakdown.</p>
              <button aria-label="Like comment">Like</button>
              <button aria-label="Comment on reply">Comment</button>
            </div>
          </div>
        </div>
      </main>
    `;

    const post = document.getElementById("post")!;
    const mainBar = document.getElementById("main-bar")!;
    const postBody = document.getElementById("post-body")!;

    expect(findActionBar(post)).toBe(mainBar);

    const prep = await prepareForCapture(post, DEFAULT_SETTINGS);
    expect(mainBar.style.display).toBe("none");
    expect(postBody.style.display).toBe("");

    prep.restore();
    expect(mainBar.style.display).toBe("");
  });

  it("hides 'Followed by' social-context banner, divider, + Follow, and action bar while preserving core post", async () => {
    document.body.innerHTML = `
      <main>
        <div id="post" class="card-xyz">
          <div id="social-row" class="row-top">
            <img src="avatar1.jpg" alt="" />
            <a href="/in/philip-williams/"><span>Followed by <strong>Philip Williams</strong></span></a>
            <div class="ctrls">
              <button aria-label="Open control menu">...</button>
              <button aria-label="Dismiss post">x</button>
            </div>
          </div>
          <hr id="top-divider" />
          <div id="author-row" class="row-author">
            <a href="/in/james-cuff/">James Cuff • 2nd</a>
            <span>unix whisperer and hpc apprentice</span>
            <span>9h •</span>
            <button id="follow-btn">+ Follow</button>
          </div>
          <p id="post-text">proof the silent generation way out boomer boomers<button>... more</button></p>
          <img id="post-image" src="emojis.png" alt="emojis" />
          <div id="bar">
            <button>Like</button>
            <button>Comment</button>
            <button>Repost</button>
            <button>Send</button>
          </div>
        </div>
      </main>
    `;

    const post = document.getElementById("post")!;
    const socialRow = document.getElementById("social-row")!;
    const topDivider = document.getElementById("top-divider")!;
    const authorRow = document.getElementById("author-row")!;
    const followBtn = document.getElementById("follow-btn")!;
    const postText = document.getElementById("post-text")!;
    const postImage = document.getElementById("post-image")!;
    const bar = document.getElementById("bar")!;

    expect(findSocialContextHeader(post)).toBe(socialRow);

    const prep = await prepareForCapture(post, DEFAULT_SETTINGS);
    expect(socialRow.style.display).toBe("none");
    expect(topDivider.style.display).toBe("none");
    expect(followBtn.style.opacity).toBe("0");
    expect(followBtn.style.visibility).toBe("hidden");
    expect(bar.style.display).toBe("none");
    expect(authorRow.style.display).toBe("");
    expect(postText.style.display).toBe("");
    expect(postImage.style.display).toBe("");

    prep.restore();
    expect(socialRow.style.display).toBe("");
    expect(topDivider.style.display).toBe("");
    expect(followBtn.style.opacity).toBe("");
    expect(followBtn.style.visibility).toBe("");
    expect(bar.style.display).toBe("");
  });

  it("matches likes this, commented on this, and Suggested banners", () => {
    const cases = ["Alice likes this", "Bob commented on this", "Suggested"];
    for (const label of cases) {
      document.body.innerHTML = `
        <div id="post">
          <div id="banner"><span>${label}</span><button aria-label="Dismiss">x</button></div>
          <div id="author"><a href="/in/real/">Real Author</a><span>2h •</span></div>
          <p>Some content.</p>
        </div>
      `;
      const post = document.getElementById("post")!;
      const banner = document.getElementById("banner")!;
      expect(findSocialContextHeader(post)).toBe(banner);
    }
  });

  it("returns null for findSocialContextHeader on a normal post without a social-context banner", () => {
    document.body.innerHTML = `
      <div id="post">
        <div id="author">
          <a href="/in/jane-doe/">Jane Doe</a>
          <span>Staff Engineer</span>
          <span>3h •</span>
        </div>
        <p>No banner above this post.</p>
        <div id="bar">
          <button>Like</button>
          <button>Comment</button>
        </div>
      </div>
    `;
    const post = document.getElementById("post")!;
    expect(findSocialContextHeader(post)).toBeNull();
  });

  it("hides Boost/Promote banner, ... menu, action bar, and Analytics footer on your own post", async () => {
    document.body.innerHTML = `
      <main>
        <div id="post">
          <div id="boost-row">
            <span>Promote this post to reach people who matter to you.</span>
            <button>Boost</button>
          </div>
          <hr id="boost-divider" />
          <div id="author-row">
            <a href="/in/diogo-sousa/">Diogo Sousa • You</a>
            <span>Engineering Manager | OWASP Lisboa</span>
            <span>4d •</span>
            <button id="menu-btn" aria-label="Open menu">...</button>
          </div>
          <p id="post-body">Tomorrow we celebrate a Festivus for the rest of us.</p>
          <div id="media">
            <img id="img-1" src="guide.png" alt="guide" />
            <img id="img-2" src="tree.png" alt="tree" />
          </div>
          <div id="bar">
            <button>Like</button>
            <button>Comment</button>
            <button>Repost</button>
            <button>Send</button>
          </div>
          <hr id="analytics-divider" />
          <div id="analytics-row">
            <span>419 impressions</span>
            <a href="/analytics/post-summary/urn:li:activity:999/">View analytics</a>
          </div>
        </div>
      </main>
    `;

    const post = document.getElementById("post")!;
    const boostRow = document.getElementById("boost-row")!;
    const boostDivider = document.getElementById("boost-divider")!;
    const authorRow = document.getElementById("author-row")!;
    const menuBtn = document.getElementById("menu-btn")!;
    const postBody = document.getElementById("post-body")!;
    const img1 = document.getElementById("img-1")!;
    const img2 = document.getElementById("img-2")!;
    const bar = document.getElementById("bar")!;
    const analyticsDivider = document.getElementById("analytics-divider")!;
    const analyticsRow = document.getElementById("analytics-row")!;

    expect(findBoostBanner(post)).toBe(boostRow);
    expect(findAnalyticsBar(post)).toBe(analyticsRow);

    const prep = await prepareForCapture(post, DEFAULT_SETTINGS);
    expect(boostRow.style.display).toBe("none");
    expect(boostDivider.style.display).toBe("none");
    expect(menuBtn.style.opacity).toBe("0");
    expect(menuBtn.style.visibility).toBe("hidden");
    expect(bar.style.display).toBe("none");
    expect(analyticsDivider.style.display).toBe("none");
    expect(analyticsRow.style.display).toBe("none");
    expect(authorRow.style.display).toBe("");
    expect(postBody.style.display).toBe("");
    expect(img1.style.display).toBe("");
    expect(img2.style.display).toBe("");

    prep.restore();
    expect(boostRow.style.display).toBe("");
    expect(boostDivider.style.display).toBe("");
    expect(menuBtn.style.opacity).toBe("");
    expect(menuBtn.style.visibility).toBe("");
    expect(bar.style.display).toBe("");
    expect(analyticsDivider.style.display).toBe("");
    expect(analyticsRow.style.display).toBe("");
  });

  it("does not hide post prose mentioning impressions or boost this post when no author bars exist", async () => {
    document.body.innerHTML = `
      <main>
        <div id="post">
          <div id="author-row">
            <a href="/in/diogo-sousa/">Diogo Sousa • You</a>
            <span>4d •</span>
          </div>
          <p id="post-body">My post got 419 impressions and I did not boost this post at all.</p>
          <div id="bar">
            <button>Like</button>
            <button>Comment</button>
          </div>
        </div>
      </main>
    `;

    const post = document.getElementById("post")!;
    const postBody = document.getElementById("post-body")!;

    expect(findBoostBanner(post)).toBeNull();
    expect(findAnalyticsBar(post)).toBeNull();

    const prep = await prepareForCapture(post, DEFAULT_SETTINGS);
    expect(postBody.style.display).toBe("");
    prep.restore();
  });

  it("hides Analytics bar even when it contains a small 16x16 icon img", async () => {
    document.body.innerHTML = `
      <main>
        <div id="post">
          <div id="author-row">
            <a href="/in/diogo-sousa/">Diogo Sousa • You</a>
            <span>4d •</span>
          </div>
          <p id="post-body">Post prose here.</p>
          <img id="photo" src="photo.jpg" width="600" height="400" alt="photo" />
          <div id="div-before-bar" style="height: 1px;"></div>
          <div id="bar">
            <button>Like</button>
            <button>Comment</button>
          </div>
          <div id="analytics-row">
            <img src="chart-icon.png" width="16" height="16" alt="" />
            <span>419 impressions</span>
            <a href="/analytics/post-summary/urn:li:activity:999/">View analytics</a>
          </div>
        </div>
      </main>
    `;

    const post = document.getElementById("post")!;
    const analyticsRow = document.getElementById("analytics-row")!;
    const divBeforeBar = document.getElementById("div-before-bar")!;
    const photo = document.getElementById("photo")!;

    expect(findAnalyticsBar(post)).toBe(analyticsRow);

    const prep = await prepareForCapture(post, DEFAULT_SETTINGS);
    expect(analyticsRow.style.display).toBe("none");
    expect(divBeforeBar.style.display).toBe("none");
    expect(photo.style.display).toBe("");
    prep.restore();
    expect(analyticsRow.style.display).toBe("");
    expect(divBeforeBar.style.display).toBe("");
  });

  it("matches extended social-context banners and ignores timestampless body text", () => {
    const banners = [
      "Philip Williams and 2 other connections follow James Cuff",
      "Suggested for you",
      "From your network",
    ];
    for (const label of banners) {
      document.body.innerHTML = `
        <div id="post">
          <div id="banner"><span>${label}</span><button aria-label="Dismiss">x</button></div>
          <div id="author"><a href="/in/james/">James Cuff</a><span>2h •</span></div>
          <p>Post copy.</p>
        </div>
      `;
      expect(findSocialContextHeader(document.getElementById("post")!)).toBe(
        document.getElementById("banner")
      );
    }

    // Timestampless post containing `<p>Suggested</p>` in body must NOT match.
    document.body.innerHTML = `
      <div id="post">
        <div id="author"><a href="/in/jane/">Jane Doe</a></div>
        <p id="body-p">Suggested</p>
      </div>
    `;
    expect(findSocialContextHeader(document.getElementById("post")!)).toBeNull();
  });

  it("hides deeply nested obfuscated fixed navbar (depth > 3) while preserving shared post content", async () => {
    document.body.innerHTML = `
      <div id="root">
        <div class="l1">
          <div class="l2">
            <div class="l3">
              <div class="l4">
                <div class="l5">
                  <div class="l6" id="deep-nav" style="position: fixed; top: 0; left: 0; right: 0; height: 52px;">
                    Home Network Jobs Messaging
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        <main>
          <div data-urn="urn:li:activity:outer" id="outer-post">
            <div id="outer-author">
              <a href="/in/sharer/">Outer Sharer</a>
              <span>1h •</span>
            </div>
            <p id="outer-copy">Hard to keep track. Best prepare for the worst.</p>
            <div data-urn="urn:li:activity:inner" id="inner-post">
              <a href="/in/golam/">Golam Sarwar</a>
              <span>12h •</span>
              <p id="inner-copy">BREAKING NEWS: major appliance brands hacked.</p>
              <img id="inner-img" src="breaking.jpg" width="600" height="400" alt="" />
            </div>
            <div id="outer-bar">
              <button>Like</button>
              <button>Comment</button>
              <button>Repost</button>
              <button>Send</button>
            </div>
          </div>
        </main>
      </div>
    `;

    const post = document.getElementById("outer-post")!;
    const deepNav = document.getElementById("deep-nav")!;
    const outerBar = document.getElementById("outer-bar")!;
    const outerCopy = document.getElementById("outer-copy")!;
    const innerCopy = document.getElementById("inner-copy")!;
    const innerImg = document.getElementById("inner-img")!;

    const prep = await prepareForCapture(post, DEFAULT_SETTINGS);
    expect(deepNav.style.opacity).toBe("0");
    expect(deepNav.style.visibility).toBe("hidden");
    expect(deepNav.style.pointerEvents).toBe("none");
    expect(outerBar.style.display).toBe("none");
    expect(outerCopy.style.display).toBe("");
    expect(innerCopy.style.display).toBe("");
    expect(innerImg.style.display).toBe("");

    prep.restore();
    expect(deepNav.style.opacity).toBe("");
    expect(deepNav.style.visibility).toBe("");
    expect(deepNav.style.pointerEvents).toBe("");
    expect(outerBar.style.display).toBe("");
  });

  it("hideOccludingOverlays hides floating overlays returned by elementsFromPoint and restores them", async () => {
    document.body.innerHTML = `
      <div id="floating-bar" style="position: fixed; top: 0; left: 0; width: 100%; height: 48px;">Floating</div>
      <div id="post"><a href="/in/jane/">Jane Doe</a><p>Body</p></div>
    `;

    const post = document.getElementById("post")!;
    const floating = document.getElementById("floating-bar")!;
    post.getBoundingClientRect = () =>
      ({
        left: 300,
        top: 0,
        right: 900,
        bottom: 600,
        width: 600,
        height: 600,
        x: 300,
        y: 0,
        toJSON: () => {},
      }) as DOMRect;

    const origElementsFromPoint = document.elementsFromPoint;
    Object.defineProperty(document, "elementsFromPoint", {
      configurable: true,
      value: () => [floating, post, document.body, document.documentElement],
    });

    try {
      const prep = await prepareForCapture(post, {
        ...DEFAULT_SETTINGS,
        hideActionBar: false,
        hideSocialContext: false,
        hideAuthorTools: false,
      });

      // Reset style to simulate an overlay appearing dynamically after scrolling.
      floating.style.cssText = "position: fixed; top: 0; left: 0; width: 100%; height: 48px;";
      const prep2 = await prepareForCapture(post, {
        ...DEFAULT_SETTINGS,
        hideActionBar: false,
        hideSocialContext: false,
        hideAuthorTools: false,
      });
      // Also confirm calling hideOccludingOverlays directly works cleanly.
      const hid = prep2.hideOccludingOverlays();
      expect(typeof hid).toBe("boolean");
      expect(floating.style.opacity).toBe("0");
      expect(floating.style.visibility).toBe("hidden");
      expect(floating.style.pointerEvents).toBe("none");

      prep2.restore();
      expect(floating.style.opacity).toBe("");
      expect(floating.style.visibility).toBe("");
      expect(floating.style.pointerEvents).toBe("");
      prep.restore();
    } finally {
      Object.defineProperty(document, "elementsFromPoint", {
        configurable: true,
        value: origElementsFromPoint,
      });
    }
  });
});
