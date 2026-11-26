import { build } from "esbuild";
import { copyFile, cp, mkdir, rm } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const mobile = path.dirname(fileURLToPath(import.meta.url));
const root = path.dirname(mobile);
const output = path.join(mobile, "www");
// 每次从空目录开始，避免下线文章和旧图片留进下一版安装包。
await rm(output, { recursive: true, force: true });
await mkdir(path.join(output, "art"), { recursive: true });
await cp(path.join(root, "public/art/deck"), path.join(output, "art/deck"), { recursive: true });
await cp(path.join(root, "public/art/vault"), path.join(output, "art/vault"), { recursive: true });
execFileSync("pnpm", ["exec", "tsx", "mobile/export-library.ts"], { cwd: root, stdio: "inherit" });
execFileSync(path.join(mobile, "node_modules/.bin/tailwindcss"), ["-i", "src/app/globals.css", "-o", "mobile/www/galley.css", "--minify"], { cwd: root, stdio: "inherit" });
await copyFile(path.join(root, "src/app/about/profile.css"), path.join(output, "profile.css"));
await copyFile(path.join(mobile, "index.html"), path.join(output, "index.html"));
await build({
  absWorkingDir: root, entryPoints: { reader: "mobile/reader.tsx" }, outdir: output,
  bundle: true, splitting: true, format: "esm", minify: true, jsx: "automatic",
  target: ["safari15.4", "chrome100"], chunkNames: "chunks/[name]-[hash]",
  assetNames: "fonts/[name]-[hash]", loader: { ".woff": "file", ".woff2": "file", ".ttf": "file" },
  define: { "process.env.NODE_ENV": '"production"' },
  alias: { "next/link": "./mobile/link.tsx", fs: "./src/render/client/empty-module.ts" }
});
