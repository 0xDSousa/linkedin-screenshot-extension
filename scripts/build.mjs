import { cpSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";
import { generateIcons } from "./generate-icons.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = join(__dirname, "..");
const distDir = join(rootDir, "dist");
const publicDir = join(rootDir, "public");
const watch = process.argv.includes("--watch");

function copyStaticAssets() {
  mkdirSync(distDir, { recursive: true });
  for (const file of ["manifest.json", "popup.html", "popup.css"]) {
    cpSync(join(publicDir, file), join(distDir, file));
  }
  generateIcons(join(distDir, "icons"));
}

const targets = [
  {
    entryPoints: [join(rootDir, "src/background/index.ts")],
    outfile: join(distDir, "background.js"),
    format: "esm",
  },
  {
    entryPoints: [join(rootDir, "src/content/index.ts")],
    outfile: join(distDir, "content.js"),
    format: "iife",
  },
  {
    entryPoints: [join(rootDir, "src/popup/index.ts")],
    outfile: join(distDir, "popup.js"),
    format: "iife",
  },
];

async function run() {
  copyStaticAssets();

  const commonOptions = {
    bundle: true,
    target: "chrome120",
    sourcemap: false,
    logLevel: "info",
  };

  if (watch) {
    const contexts = await Promise.all(
      targets.map((t) => esbuild.context({ ...commonOptions, ...t }))
    );
    await Promise.all(contexts.map((ctx) => ctx.watch()));
    console.log("Watching for changes...");
  } else {
    await Promise.all(targets.map((t) => esbuild.build({ ...commonOptions, ...t })));
    console.log("Build complete -> dist/");
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
