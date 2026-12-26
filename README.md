<p align="center">
  <img src="assets/banner.svg" alt="LinkedIn Post Screenshot — One-click clutter-free PNG captures right from your feed" width="100%" />
</p>

<p align="center">
  <a href="https://github.com/0xDSousa/linkedin-screenshot-extension/actions/workflows/ci.yml"><img src="https://github.com/0xDSousa/linkedin-screenshot-extension/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/0xDSousa/linkedin-screenshot-extension/actions/workflows/codeql.yml"><img src="https://github.com/0xDSousa/linkedin-screenshot-extension/actions/workflows/codeql.yml/badge.svg" alt="CodeQL" /></a>
  <a href="public/manifest.json"><img src="https://img.shields.io/badge/chrome-Manifest%20V3-0A66C2?style=flat-square&logo=googlechrome&logoColor=white" alt="Chrome Manifest V3" /></a>
  <a href="tsconfig.json"><img src="https://img.shields.io/badge/TypeScript-strict-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript strict" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-22C55E?style=flat-square" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/local--first-zero%20external%20requests-6366F1?style=flat-square" alt="Local-First, Zero External Requests" />
</p>

A lightweight Manifest V3 Chrome extension that floats a slim camera side-tab button alongside LinkedIn feed posts so you can download clean PNG screenshots of the core post in one click.

## Key Features

- **Slim floating side tab:** Rendered inside a single Shadow DOM host on `document.body` so LinkedIn's `overflow: hidden` never clips the button and it never leaks into screenshots. Automatically tucks inside the card corner on narrow viewports and matches light/dark mode.
- **Clutter-free core post by default:**
  - Strips the bottom Like / Comment / Repost / Send bar (plus its divider and any open comment box).
  - Strips the top social-context banner (`Followed by ...`, `X likes/commented/reposted this`, `Suggested`, etc.) and its trailing divider.
  - Hides header controls (`+ Follow`, `...`, `×`) and temporarily hides LinkedIn's fixed navbar, messaging dock, and floating pills during capture, restoring everything immediately in a `finally` block.
  - Clips output PNG corners to the card's computed `border-radius` for crisp transparent corners.
- **Tall post support:** Automatically scrolls and stitches posts taller than the viewport in `OffscreenCanvas`, pacing `chrome.tabs.captureVisibleTab` calls to respect Chrome's rate limit.
- **Resilient DOM detection:** Layers semantic/data attributes (`data-urn`, `data-id`, `data-view-name`) with a class-agnostic structural fallback for obfuscated React markup, and deduplicates nested reposts so the outer card is captured.
- **Smart filenames:** Downloads PNGs as `linkedin-<author>-<YYYY-MM-DD-HHmmss>.png`, skipping social-context links so filenames credit the post author.

---

## Privacy & Permissions

- **Zero external requests & zero telemetry:** Everything runs locally inside Chrome. No network requests, analytics, or LinkedIn internal API scraping.
- **Why `host_permissions: ["<all_urls>"]` is declared:** Chromium requires either `activeTab` or `"<all_urls>"` in `host_permissions` to call `chrome.tabs.captureVisibleTab`. Because captures are triggered from a button injected onto the page (rather than clicking the extension toolbar icon), `activeTab` does not activate it.
- **Strict content script scope:** `content_scripts[0].matches` is restricted solely to `https://www.linkedin.com/*`, so the extension never injects into or runs on other websites.
- **`downloads` & `storage`:** Used exclusively to save the generated PNG and sync your popup toggle preferences via `chrome.storage.sync`.

---

## Install in Chrome

1. Install dependencies and build:

   ```bash
   make install
   make build
   ```
2. Open **`chrome://extensions`** in Chrome.
3. Enable **Developer mode** (top right).
4. Click **Load unpacked** and select the generated `dist/` folder.
5. Open or refresh [linkedin.com/feed](https://www.linkedin.com/feed/), hover over any post, and click the camera tab on its edge.

When updating the code, run `make build`, click the **Reload** icon on the extension card in `chrome://extensions`, and refresh your LinkedIn tab.

---

## Popup Settings

Click the extension icon in Chrome's toolbar to adjust capture defaults:

| Setting                              | Default | Description                                                            |
| ------------------------------------ | :-----: | ---------------------------------------------------------------------- |
| Hide Like / Comment / Repost bar     |   On    | Removes the action bar and any open comment box below it               |
| Hide 'Followed by / Liked by' banner |   On    | Removes the top social-context row and trailing divider                |
| Hide Boost & Analytics bars          |   On    | Removes Promote/Boost and impressions/analytics bars on your own posts |
| Hide reaction & comment counts       |   Off   | Removes the summary row above the action bar                           |
| Hide header buttons                  |   On    | Hides `+ Follow`, menu (`...`), and dismiss (`×`)                      |
| Auto-expand "...see more"            |   Off   | Clicks `...see more` / `... more` before capturing                     |
| Clip rounded card corners            |   On    | Produces transparent corners matching the card radius                  |
| Side tab placement                   |  Right  | Anchors the floating tab to the `Left` or `Right` edge                 |

---

## Project Layout

```text
linkedin-screenshot-extension/
├── .githooks/pre-commit     # Runs `make check` before commits
├── .github/
│   ├── dependabot.yml       # Monthly grouped updates (npm + actions)
│   └── workflows/
│       ├── ci.yml           # Biome lint/format, typecheck, Vitest, build
│       └── codeql.yml       # CodeQL security-extended analysis
├── assets/banner.svg        # README hero banner
├── public/                  # manifest.json, popup.html, popup.css
├── scripts/                 # esbuild bundler & zero-dep PNG icon generator
├── src/
│   ├── background/          # MV3 service worker (pacing, OffscreenCanvas stitch, download)
│   ├── content/             # detector, cleaner, overlay (Shadow DOM), capturer, entrypoint
│   ├── popup/               # Settings popup controller
│   └── shared/              # types, serialized settings, geometry, filename helpers
├── tests/                   # Vitest + jsdom unit tests
├── biome.json               # Linter & formatter configuration
├── Makefile                 # Common development & check targets
├── tsconfig.json            # Strict TypeScript config
└── vitest.config.ts         # Test runner config
```

---

## Development & Checks

```bash
make install        # npm ci
make build          # Bundle extension + generate PNG icons into dist/
make watch          # Rebuild on file changes
make lint           # biome lint .
make format         # biome format --write .
make typecheck      # tsc --noEmit
make test           # vitest run
make check          # lint + format check + typecheck + test + build
make install-hooks  # Enable .githooks/pre-commit
```

---

## Security

Please report security vulnerabilities privately as described in [SECURITY.md](SECURITY.md).

## License

This project is licensed under the [MIT License](LICENSE).
