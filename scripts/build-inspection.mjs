// Both Claude packages use this builder. Playwright resolves resources
// relative to its own modules, so preserve the runtime tree inside the MCPB.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { inspectionRuntime } from "./inspection-runtime.mjs";
import { buildSync } from "esbuild";
import { zipSync, strToU8 } from "fflate";
import { BLOCK_DEFINITIONS } from "@aimee.shop/blocks/definitions";

function filesUnder(root, prefix = "", files = {}, exclude = []) {
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (exclude.includes(entry.name)) continue;
    const path = join(root, entry.name);
    const name = prefix + entry.name;
    if (entry.isDirectory()) filesUnder(path, name + "/", files);
    else if (entry.isFile()) files[name] = readFileSync(path);
    else throw new Error(`Unexpected archive entry: ${name}`);
  }
  return files;
}

const zip = (files) => zipSync(files, { mtime: new Date(2000, 0, 1) });

export function zipPlugin(pluginDir) {
  // Keep local evaluation inputs and results out of install tests.
  const files = filesUnder(pluginDir, "", {}, ["evals", "README.md", ".DS_Store"]);
  const bundle = "aimee-inspection.mcpb";
  if (files[bundle]) files[bundle] = [files[bundle], { level: 0 }];
  return zip(files);
}

function thirdPartyNotices(root, inputs) {
  const packages = new Set(["node_modules/@aimee.shop/blocks"]);
  for (const path of Object.keys(inputs)) {
    const match = path.match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//);
    if (match) packages.add(match[1]);
  }
  return [...packages].sort().map((dir) => {
    const base = join(root, dir);
    const { name, version } = JSON.parse(readFileSync(join(base, "package.json"), "utf8"));
    const notices = readdirSync(base).filter(file => /^(license|notice)(\..*)?$/i.test(file));
    if (!notices.length) throw new Error(`Missing bundled license for ${name}`);
    return [`${name}@${version}`, ...notices.map(file => readFileSync(join(base, file), "utf8"))].join("\n");
  }).join("\n\n");
}

export function buildInspection(root, version, author) {
  const result = buildSync({
    absWorkingDir: root,
    entryPoints: ["inspection/mcp-server.ts"],
    bundle: true,
    platform: "node",
    target: "node20",
    format: "cjs",
    // Exclude the ESM source test asset resolver from the installed CJS server.
    define: { "import.meta.url": "undefined" },
    minifySyntax: true,
    // Never inherit Playwright protocol logging for interactive sign-in.
    banner: { js: "delete process.env.DEBUG; delete process.env.PWDEBUG;" },
    external: ["playwright-core"],
    write: false,
    metafile: true,
  });
  const manifest = {
    manifest_version: "0.3",
    name: "aimee-inspection",
    version,
    description: "Read-only storefront measurements with installed Chrome or Edge.",
    author,
    server: {
      type: "node",
      entry_point: "server/index.cjs",
      mcp_config: {
        command: "node",
        args: ["${__dirname}/server/index.cjs"],
        platform_overrides: {
          darwin: { command: "/bin/sh", args: ["${__dirname}/runtime/mac.sh", "${__dirname}/server/index.cjs"] },
          win32: { command: "${__dirname}/runtime/launcher.exe", args: [] },
        },
      },
    },
    tools: [{ name: "inspect" }, { name: "compare" }, { name: "storefront_access" }],
  };
  const parts = Object.fromEntries(Object.entries(BLOCK_DEFINITIONS).map(([type, definition]) => [
    type, Object.fromEntries(definition.parts.map(part => [part.className, part.name])),
  ]));
  const { inputs } = Object.values(result.metafile.outputs)[0];
  const files = {
    "manifest.json": strToU8(JSON.stringify(manifest, null, 2)),
    "server/index.cjs": result.outputFiles[0].contents,
    "server/inspect.iife.js": readFileSync(fileURLToPath(import.meta.resolve("@aimee.shop/blocks/inspect.iife.js"))),
    "server/parts.json": strToU8(JSON.stringify(parts)),
    "THIRD_PARTY_NOTICES.txt": strToU8(thirdPartyNotices(root, inputs)),
    "LICENSE": readFileSync(join(root, "aimee-shop", "LICENSE")),
  };
  const runtime = "node_modules/playwright-core";
  for (const file of ["package.json", "index.js", "index.mjs", "browsers.json", "LICENSE", "NOTICE", "ThirdPartyNotices.txt"]) {
    files[`${runtime}/${file}`] = readFileSync(join(root, runtime, file));
  }
  filesUnder(join(root, runtime, "lib"), runtime + "/lib/", files);
  Object.assign(files, inspectionRuntime(root));
  return zip(files);
}
