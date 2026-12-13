// Run against a trusted local build with node scripts/smoke-dev-package.mjs [zip].
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { unzipSync } from "fflate";

function extract(file, root) {
  for (const [name, data] of Object.entries(unzipSync(readFileSync(file)))) {
    const path = resolve(root, name);
    assert(path.startsWith(root + sep), "archive entry outside extraction directory");
    if (name.endsWith("/")) continue;
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, data);
  }
}

const client = new Client({ name: "dev-package-smoke", version: "1.0.0" });
const widths = [390, 1100, 1440, 1920];
const fixtures = new Map(["reference", "target"].map(name => [
  "/" + name, readFileSync(new URL(`../inspection/fixtures/${name}.html`, import.meta.url)),
]));
const temp = mkdtempSync(join(tmpdir(), "dev-package-"));
const plugin = join(temp, "plugin");
const bundle = join(temp, "bundle");
let requests = 0;
const pages = createServer((req, res) => {
  if (!fixtures.has(req.url)) return res.writeHead(404).end();
  requests++;
  res.writeHead(200, { "Content-Type": "text/html", "Cache-Control": "no-store" });
  res.end(fixtures.get(req.url));
});

async function call(name, args) {
  const result = await client.callTool({ name, arguments: args });
  assert(!result.isError, result.content[0]?.text);
  assert.equal(result.structuredContent.status, "ok");
  return result.structuredContent;
}

async function check(title, run) {
  try {
    await run();
    console.log("PASS", title);
    return true;
  } catch (error) {
    console.error("FAIL", title, error.message.replace(/\s+/g, " "));
    process.exitCode = 1;
    return false;
  }
}

async function smoke() {
  if (!await check("[PBT-33] extracted server lists inspect and compare", async () => {
    extract(process.argv[2] ?? ".dev-pack/aimee-dev.zip", plugin);
    const manifest = JSON.parse(readFileSync(join(plugin, ".claude-plugin/plugin.json")));
    assert.equal(manifest.mcpServers, "./aimee-inspection.mcpb");
    extract(join(plugin, manifest.mcpServers), bundle);
    const { server } = JSON.parse(readFileSync(join(bundle, "manifest.json")));
    const config = server.mcp_config;
    assert.equal(config.command, "node");
    assert.deepEqual(config.args, ["${__dirname}/server/index.cjs"]);
    await client.connect(new StdioClientTransport({
      command: process.execPath,
      args: config.args.map(arg => arg.replace("${__dirname}", bundle)),
      cwd: bundle,
      env: { HOME: temp, TMPDIR: temp, PATH: "/usr/bin:/bin", NODE_PATH: "" },
    }));
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map(tool => tool.name).sort(), ["compare", "inspect"]);
  })) return;

  pages.listen(0, "127.0.0.1");
  await once(pages, "listening");
  const base = "http://127.0.0.1:" + pages.address().port;
  const targetUrl = base + "/target";
  let report;
  await check("[PBT-33] compare both regions at 390 1100 1440 1920", async () => {
    report = await call("compare", {
      referenceUrl: base + "/reference", targetUrl, region: "#hero", targetRegion: "#inset", widths,
    });
    assert.deepEqual(report.widths, { reference: widths, target: widths });
    assert.deepEqual(report.samples, widths.map(String));
    assert.deepEqual(report.loads, { reference: 1, target: 1 });
    assert.equal(requests, 2);
  });
  if (report) {
    await check("[PBT-34] omitted target selector adds zero loads and reference reads", async () => {
      const before = requests;
      const result = await call("compare", {
        targetUrl, referenceHandle: report.handle,
        detail: { element: "region0", property: "width", sample: "1100" },
      });
      assert.deepEqual(result.loads, { reference: 0, target: 0 });
      assert.equal(result.referenceReads, 0);
      assert.equal(requests, before);
      assert.equal(result.detail?.from, 1100);
      assert.equal(result.detail?.to, 1100);
    });
    await check("[PBT-35] content-box positioning area at 1440 is 1280 x 620", async () => {
      for (const [property, expected] of [
        ["background-origin", "content-box"], ["background-width", 1280], ["background-height", 620],
      ]) {
        const result = await call("compare", {
          targetUrl, targetRegion: "#inset", referenceHandle: report.handle,
          detail: { element: "region0", property, sample: "1440" },
        });
        assert.equal(result.detail?.from, expected, property + " got " + result.detail?.from);
      }
    });
    await check("[PBT-35] wrap exception only at 1100", () => {
      const wraps = report.lines.filter(line => line.includes("wrapped"));
      assert(wraps.length, "missing wrap in " + report.lines.join(" "));
      for (const line of wraps) assert.match(line, /(?:button|span)\d+ wrapped false -> true.* @1100$/);
    });
  }
}

try {
  await smoke();
} finally {
  pages.close();
  try {
    await client.close();
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}
