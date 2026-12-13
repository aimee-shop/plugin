// Run against a trusted local build with node scripts/smoke-dev-package.mjs [zip].
import { execFileSync } from "node:child_process";
import { createHash, X509Certificate } from "node:crypto";
import { createServer as createSecureServer } from "node:https";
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

let client = new Client({ name: "dev-package-smoke", version: "1.0.0" });
const widths = [390, 1100, 1440, 1920];
const fixtures = new Map(["reference", "target"].map(name => [
  "/" + name, readFileSync(new URL(`../inspection/fixtures/${name}.html`, import.meta.url)),
]));
const temp = mkdtempSync(join(tmpdir(), "dev-package-"));
const plugin = join(temp, "plugin");
const bundle = join(temp, "bundle");
let requests = 0, leaks = 0;
const pages = createServer((req, res) => {
  if (req.headers.cookie || req.url === "/forbidden") leaks++;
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
      env: { HOME: temp, TMPDIR: temp, TEMP: temp, TMP: temp, NODE_PATH: "" },
    }));
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map(tool => tool.name).sort(), ["compare", "inspect", "storefront_access"]);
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
  await check("[PBT-45] one local sign-in, isolated four-width reuse, cached detail, end and cancellation",
    () => protectedSmoke(base));
}

async function protectedSmoke(base) {
  // The public server and protected server share a hostname but not a port.
  // A reused context would send the host cookie to the public server.
  const key = join(temp, "key.pem");
  const cert = join(temp, "cert.pem");
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
    "-subj", "/CN=127.0.0.1", "-keyout", key, "-out", cert], { stdio: "ignore" });
  const publicKey = new X509Certificate(readFileSync(cert)).publicKey;
  const pin = createHash("sha256").update(publicKey.export({ format: "der", type: "spki" })).digest("base64");
  let submits = 0, reads = 0, mutations = 0, publicReads = 0;
  const gated = createSecureServer({ key: readFileSync(key), cert: readFileSync(cert) }, (req, res) => {
    if (req.url === "/login" && req.method === "POST") {
      submits++;
      let body = "";
      req.on("data", chunk => { body += chunk; });
      req.on("end", () => {
        if (body !== "password=fixture-only-input") return res.writeHead(403).end();
        res.writeHead(303, { "Set-Cookie": "fixture-only-state=yes; HttpOnly; Path=/", location: "/ready" }).end();
      });
      return;
    }
    if (req.method !== "GET") mutations++;
    if (req.url === "/public") {
      publicReads++;
      if (req.headers.cookie) leaks++;
      res.writeHead(200, { "Content-Type": "text/html" }).end(fixtures.get("/reference"));
      return;
    }
    if (req.url === "/ready") {
      res.writeHead(200, { "Content-Type": "text/html" }).end('<script>onload=()=>fetch("/confirmed")</script>');
      return;
    }
    if (req.url === "/confirmed") {
      res.end("OK");
      gated.emit("signed-in");
      return;
    }
    if (req.url !== "/gate" && req.url !== "/cancel") return res.writeHead(404).end();
    reads++;
    res.setHeader("Content-Type", "text/html");
    if (!req.headers.cookie?.includes("fixture-only-state=yes")) {
      res.end('<main><form action="/login" method="post"><input name="password" type="password">' +
        '<button>fixture-only-form</button></form></main>');
      return;
    }
    res.end(fixtures.get("/target") + '<script>fetch("/write",{method:"POST"}).catch(()=>{})</script>' +
      '<img src="' + base + '/forbidden">');
  }).listen(0, "127.0.0.1");
  await once(gated, "listening");
  try {
    const origin = "https://127.0.0.1:" + gated.address().port;
    writeFileSync(join(bundle, "fixture.json"), JSON.stringify({ origin, pin }));
    writeFileSync(join(bundle, "person.cjs"), readFileSync(new URL("../inspection/fixtures/person.cjs", import.meta.url)));
    const windows = () => readFileSync(join(bundle, "windows"), "utf8");
    writeFileSync(join(bundle, "windows"), "");
    await client.close();
    client = new Client({ name: "fixture-person", version: "1.0.0" });
    const transport = new StdioClientTransport({
      command: process.execPath, cwd: bundle, stderr: "pipe",
      args: ["--require", join(bundle, "person.cjs"), join(bundle, "server/index.cjs")],
      env: { HOME: temp, TMPDIR: temp, TEMP: temp, TMP: temp, NODE_PATH: "" },
    });
    let diagnostics = "";
    transport.stderr.on("data", chunk => { diagnostics += chunk; });
    await client.connect(transport);
    const invoke = async (name, args, status) => {
      const response = await client.callTool({ name, arguments: args });
      assert(!/fixture-only-/.test(JSON.stringify(response) + diagnostics), "private fixture data in output");
      assert.equal(response.structuredContent?.status, status);
      return response.structuredContent;
    };
    const targetUrl = origin + "/gate";
    const compare = { referenceUrl: base + "/reference", targetUrl, region: "#hero", targetRegion: "#inset", widths };
    const gate = await invoke("compare", compare, "access-required");
    assert.equal(gate.site, origin);
    assert.equal(gate.side, "target");
    assert(gate.offer && !gate.samples);
    assert.equal(windows(), "");
    const signedIn = once(gated, "signed-in", { signal: AbortSignal.timeout(15000) });
    const [{ accessId }] = await Promise.all([
      invoke("storefront_access", { action: "start", offer: gate.offer }, "waiting-for-user"), signedIn,
    ]);
    assert.equal(windows(), "open ");
    // Even on one origin the public peer always uses an anonymous context.
    const same = { ...compare, accessId, referenceUrl: origin + "/public", widths: [390] };
    await invoke("compare", same, "ok");
    await invoke("compare", { ...same, referenceUrl: targetUrl, targetUrl: same.referenceUrl,
      region: "#inset", targetRegion: "#hero" }, "ok");
    assert.equal(publicReads, 2);
    assert.equal(leaks, 0);
    const first = await invoke("compare", { ...compare, accessId }, "ok");
    assert.deepEqual(first.widths, { reference: widths, target: widths });
    assert.deepEqual(first.loads, { reference: 1, target: 1 });
    const before = [requests, reads];
    const detail = { targetUrl, referenceHandle: first.handle,
      detail: { element: "region0", property: "width", sample: "1100" } };
    await invoke("compare", detail, "reference-unavailable");
    const cached = await invoke("compare", { ...detail, accessId }, "ok");
    assert.deepEqual(cached.loads, { reference: 0, target: 0 });
    assert.equal(cached.referenceReads, 0);
    assert.equal(cached.detail.to, 1100);
    assert.deepEqual([requests, reads], before);
    await invoke("inspect", { url: targetUrl, region: "#unavailable", widths: [390], accessId }, "capture-failed");
    const inspected = await invoke("inspect", { url: targetUrl, region: "#inset", widths, accessId }, "ok");
    assert.equal(inspected.loads, 1);
    assert.equal(submits, 1);
    assert.equal(mutations, 0);
    assert.equal(leaks, 0);
    await invoke("storefront_access", { action: "end" }, "ended");
    assert.equal(windows(), "open closed ");
    await invoke("compare", { referenceHandle: inspected.handle, targetUrl, accessId }, "access-unavailable");
    await invoke("compare", { referenceHandle: inspected.handle, targetUrl }, "reference-unavailable");
    const next = await invoke("inspect", { url: targetUrl, region: "main" }, "access-required");
    assert(next.offer && next.offer !== gate.offer);
    await invoke("storefront_access", { action: "end" }, "ended");
    await invoke("storefront_access", { action: "start", offer: next.offer }, "access-unavailable");
    const cancelled = await invoke("compare", { referenceUrl: origin + "/cancel", region: "main",
      targetUrl: base + "/target" }, "access-required");
    assert.equal(cancelled.side, "reference");
    await invoke("storefront_access", { action: "start", offer: cancelled.offer }, "waiting-for-user");
    await invoke("storefront_access", { action: "end" }, "ended");
    assert.equal(windows(), "open closed open closed ");
    const remaining = await invoke("inspect", { url: origin + "/cancel", region: "main" }, "access-required");
    const waiting = await invoke("storefront_access", { action: "start", offer: remaining.offer }, "waiting-for-user");
    const denied = await invoke("inspect", { url: origin + "/cancel", region: "main", accessId: waiting.accessId },
      "access-required");
    assert(!denied.offer && !denied.samples);
    assert.equal(windows(), "open closed open closed open closed ");
    assert.equal(submits, 1);
    await client.close();
    assert(!/fixture-only-/.test(diagnostics), "private fixture data in diagnostics");
  } finally {
    gated.close();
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
