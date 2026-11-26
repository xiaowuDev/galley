// Next's standalone trace may retain an external package's manifest without its
// dynamically imported modules. Ship the dependency trees used by article rendering.
import { copyFileSync, cpSync, existsSync, lstatSync, readFileSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { join, relative, resolve, sep } from "node:path";

const root = process.cwd();
const store = join(root, "node_modules/.pnpm");
const standalone = join(root, ".next/standalone");
const visited = new Set();

function copyPackage(packageDir) {
  const directory = realpathSync(packageDir);
  const entry = relative(store, directory).split(sep)[0];
  if (!entry || entry === "..") throw new Error("Expected a pnpm virtual store entry for " + directory);
  if (visited.has(entry)) return;
  visited.add(entry);
  cpSync(join(store, entry), join(standalone, "node_modules/.pnpm", entry), {
    recursive: true,
    verbatimSymlinks: true,
    filter: (source, destination) => lstatSync(source).isDirectory() || !lstatSync(destination, { throwIfNoEntry: false }),
  });
  const manifest = join(directory, "package.json");
  const pkg = JSON.parse(readFileSync(manifest, "utf8"));
  const require = createRequire(manifest);
  for (const name of Object.keys({ ...pkg.dependencies, ...pkg.optionalDependencies })) {
    const parent = require.resolve.paths(name)?.find(path => existsSync(join(path, name, "package.json")));
    if (parent) copyPackage(join(parent, name));
    else if (!pkg.optionalDependencies?.[name]) throw new Error(`Missing installed dependency ${name} of ${pkg.name}`);
  }
}

for (const name of ["shiki", "quickjs-emscripten-core", "@jitl/quickjs-singlefile-cjs-release-sync", "mermaid", "dompurify", "@resvg/resvg-js"]) {
  copyPackage(resolve("node_modules", name));
}
const nextServer = "node_modules/next/dist/compiled/next-server/app-route-turbo.runtime.prod.js";
copyFileSync(nextServer, join(standalone, nextServer));
console.log("Completed Next route runtime and", visited.size, "article-rendering dependency entries");
