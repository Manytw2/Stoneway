import { build } from "esbuild";
import postcss from "postcss";
import tailwindcss from "@tailwindcss/postcss";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const uiRoot = path.dirname(fileURLToPath(import.meta.url));
const output = path.resolve(uiRoot, "../out/webview");
await mkdir(output, { recursive: true });
await build({
  absWorkingDir: uiRoot,
  entryPoints: ["main.tsx"],
  outfile: path.join(output, "webview.js"),
  bundle: true,
  platform: "browser",
  format: "iife",
  jsx: "automatic",
  target: "es2020",
  define: { "process.env.NODE_ENV": '"production"' },
  minify: true,
  legalComments: "eof",
});

const base = path.join(uiRoot, "styles/base.css");
const styleFiles = [
  base,
  path.join(uiRoot, "styles/common.css"),
  path.join(uiRoot, "views/sidebar/sidebar.css"),
  path.join(uiRoot, "views/account/account.css"),
  path.join(uiRoot, "views/results/results.css"),
];
const stylesheet = path.join(output, "webview.css");
const rawCss = (await Promise.all(styleFiles.map((file) => readFile(file, "utf8")))).join("\n");
const css = await postcss([tailwindcss({ base: uiRoot })]).process(rawCss, { from: base, to: stylesheet });
await writeFile(stylesheet, css.css);
const fonts = path.join(output, "fonts");
await rm(path.join(output, "sites"), { recursive: true, force: true });
await rm(fonts, { recursive: true, force: true });
await cp(path.join(uiRoot, "public/fonts"), fonts, { recursive: true });
console.log(`Built Webview assets: ${output}`);
