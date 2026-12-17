// Run against a trusted local build with node scripts/smoke-dev-package.mjs [zip].
import { execFileSync } from "node:child_process";
import { createHash, X509Certificate } from "node:crypto";
import { createServer as createSecureServer } from "node:https";
import assert from "node:assert/strict";
import { once } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
const bundle = join(temp, "inspection bundle");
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

// Apply MCPB platform overrides and resolve the installed directory, as
// the host does. Keep the server separate from the smoke runner's Node.
function packagedTransport(signInFixture = false) {
  const { server } = JSON.parse(readFileSync(join(bundle, "manifest.json")));
  const config = server.mcp_config;
  const launch = { ...config, ...config.platform_overrides[process.platform] };
  const expand = value => value.replace("${__dirname}", () => bundle);
  const command = expand(launch.command);
  const desktop = ["darwin", "win32"].includes(process.platform);
  if (desktop) assert.notEqual(command, "node");
  return new StdioClientTransport({
    command, args: launch.args.map(expand), cwd: bundle,
    env: {
      HOME: temp, TMPDIR: temp, TEMP: temp, TMP: temp, NODE_PATH: "",
      PLAYWRIGHT_BROWSERS_PATH: join(temp, "empty-browsers"),
      ...(desktop && { PATH: process.platform === "win32" ? join(temp, "empty-path") : "/usr/bin:/bin" }),
      ...(process.platform === "win32" && {
        LOCALAPPDATA: temp, APPDATA: temp, USERPROFILE: temp,
      }),
      ...(signInFixture && { NODE_OPTIONS: "--require=./person.cjs" }),
    },
    ...(signInFixture && { stderr: "pipe" }),
  });
}

async function smoke() {
  if (!await check("[PBT-28] extracted plugin includes its inspection server and tools", async () => {
    extract(process.argv[2] ?? ".dev-pack/aimee-dev.zip", plugin);
    const manifest = JSON.parse(readFileSync(join(plugin, ".claude-plugin/plugin.json")));
    assert.equal(manifest.mcpServers, "./aimee-inspection.mcpb");
    extract(join(plugin, manifest.mcpServers), bundle);
    await client.connect(packagedTransport());
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map(tool => tool.name).sort(), ["compare", "inspect", "storefront_access"]);
  })) return;

  pages.listen(0, "127.0.0.1");
  await once(pages, "listening");
  const base = "http://127.0.0.1:" + pages.address().port;
  const targetUrl = base + "/target";
  if (["darwin", "win32"].includes(process.platform)) {
    await check("[PBT-26] packaged startup on a restricted PATH measures a page in the browser", async () => {
      const page = await call("inspect", { url: targetUrl, region: "#inset", widths: [1440] });
      assert.equal(page.samples["1440"].values.width, 1440);
      assert.equal(requests, 1);
    });
  }
  const beforeCompare = requests;
  let report;
  await check("[PBT-33] compare both regions at 390 1100 1440 1920", async () => {
    report = await call("compare", {
      referenceUrl: base + "/reference", targetUrl, region: "#hero", targetRegion: "#inset", widths,
    });
    assert.deepEqual(report.widths, { reference: widths, target: widths });
    assert.deepEqual(report.samples, widths.map(String));
    assert.deepEqual(report.loads, { reference: 1, target: 1 });
    assert.equal(requests - beforeCompare, 2);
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
  // Use a local font without redistributing it. The session cookie covers
  // both the shop and its sibling CDN so a browser fetch would leak it.
  const fontPath = ["/System/Library/Fonts/Supplemental/Arial.ttf", "C:/Windows/Fonts/arial.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"].find(path => existsSync(path));
  assert(fontPath, "Expected a local TrueType font for the CDN fixture");
  const font = readFileSync(fontPath);
  const key = join(temp, "key.pem");
  const cert = join(temp, "cert.pem");
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
    "-subj", "/CN=cdn.fixture.test", "-keyout", key, "-out", cert], { stdio: "ignore" });
  const publicKey = new X509Certificate(readFileSync(cert)).publicKey;
  const pin = createHash("sha256").update(publicKey.export({ format: "der", type: "spki" })).digest("base64");
  let submits = 0, reads = 0, mutations = 0, publicReads = 0;
  let failure;
  let resized = 0;
  const assets = { css: 0, font: 0, image: 0 };
  const gated = createSecureServer({ key: readFileSync(key), cert: readFileSync(cert) }, (req, res) => {
    if (req.headers.host === new URL(cdn).host) {
      if (req.headers.cookie || req.headers.authorization || req.method !== "GET") leaks++;
      if (failure !== "cors" || req.url !== "/font.ttf") res.setHeader("Access-Control-Allow-Origin", "*");
      if (req.url === "/style.css") {
        assets.css++;
        if (failure === "redirect") return res.writeHead(302, { location: base + "/forbidden" }).end();
        return res.writeHead(200, { "Content-Type": "text/css", "Set-Cookie": "cdn=unwanted; Domain=fixture.test" })
          .end('@font-face{font-family:Fixture;src:url(/font.ttf)} #inset{box-sizing:border-box;width:777px} #inset button{font-family:Fixture}');
      }
      if (req.url === "/font.ttf") {
        assets.font++;
        return res.writeHead(200, { "Content-Type": "font/ttf" }).end(font);
      }
      if (req.url === "/image.svg" || req.url === "/wide.svg") {
        assets.image++;
        const send = () => res.writeHead(200, { "Content-Type": "image/svg+xml" })
          .end('<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12"/>');
        if (req.url === "/wide.svg") {
          resized++;
          return setTimeout(send, 400);
        }
        return send();
      }
      leaks++;
      return res.writeHead(403).end();
    }
    if (req.headers.cookie?.includes("cdn=unwanted")) leaks++;
    if (req.url === "/slow.svg") {
      // Hold load past the asset deadline while the gate becomes visible.
      setTimeout(() => res.writeHead(504).end(), 10000).unref();
      return;
    }
    if (req.url === "/login" && req.method === "POST") {
      submits++;
      let body = "";
      req.on("data", chunk => { body += chunk; });
      req.on("end", () => {
        if (body !== "password=fixture-only-input") return res.writeHead(403).end();
        res.writeHead(303, { "Set-Cookie": "fixture-only-state=yes; Domain=fixture.test; HttpOnly; Path=/", location: "/ready" }).end();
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
    if (req.headers.cookie?.includes("fixture-only-state=yes")) {
      if (req.url === "/redirect") return res.writeHead(302, { location: base + "/forbidden" }).end();
      if (req.url === "/same") return res.writeHead(302, { location: "/normal" }).end();
      if (req.url === "/expired") return res.writeHead(302, { location: "/login" }).end();
      if (req.url === "/login") return res.writeHead(200, { "Content-Type": "text/html" })
        .end('<main><input type="password"></main>');
      if (req.url === "/unauthorized") return res.writeHead(401).end();
      if (req.url === "/late-gate") {
        return res.writeHead(200, { "Content-Type": "text/html",
          "Set-Cookie": "fixture-only-state=; Max-Age=0; Domain=fixture.test; HttpOnly; Path=/" })
          .end('<main id="inset"><img src="/slow.svg"><input hidden type="password"></main>' +
            '<script>setTimeout(()=>document.querySelector("input").hidden=false,350)</script>');
      }
    }
    if (!["/gate", "/cancel", "/control", "/no-cors", "/normal"].includes(req.url)) return res.writeHead(404).end();
    reads++;
    res.setHeader("Content-Type", "text/html");
    if (req.url !== "/control" && !req.headers.cookie?.includes("fixture-only-state=yes")) {
      res.end('<main><form action="/login" method="post"><input name="password" type="password">' +
        '<button>fixture-only-form</button></form></main>');
      return;
    }
    res.end(fixtures.get("/target") + '<link rel="stylesheet" href="' + cdn + '/style.css">' +
      '<picture><source media="(min-width:1000px)" srcset="' + cdn + '/wide.svg">' +
      '<img src="' + cdn + '/image.svg"></picture><script>fetch("/write",{method:"POST"}).catch(()=>{});' +
      'document.fonts.load("20px Fixture").then(faces=>{if(faces.length)document.querySelector("#inset").style.height="555px"})</script>');
  }).listen(0, "127.0.0.1");
  await once(gated, "listening");
  const cdn = "https://cdn.fixture.test:" + gated.address().port;
  try {
    const origin = "https://shop.fixture.test:" + gated.address().port;
    writeFileSync(join(bundle, "fixture.json"), JSON.stringify({ origin, pin, ca: readFileSync(cert, "utf8") }));
    writeFileSync(join(bundle, "person.cjs"), readFileSync(new URL("../inspection/fixtures/person.cjs", import.meta.url)));
    const windows = () => readFileSync(join(bundle, "windows"), "utf8");
    writeFileSync(join(bundle, "windows"), "");
    await client.close();
    client = new Client({ name: "fixture-person", version: "1.0.0" });
    const transport = packagedTransport(true);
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
    const control = await invoke("inspect", { url: origin + "/control", region: "#inset", widths: [1100] }, "ok");
    const expected = control.samples["1100"].values;
    assert.equal(expected.width, 777);
    assert.equal(expected.height, 555);
    // Browser load plus one anonymous stylesheet read for attribution.
    assert.deepEqual(assets, { css: 2, font: 1, image: 1 });
    assert.equal(control.samples["1100"].styles.width.stylesheetHost, "cdn.fixture.test");
    const compare = { referenceUrl: base + "/reference", targetUrl, region: "#hero", targetRegion: "#inset", widths };
    const gate = await invoke("compare", compare, "access-required");
    assert.equal(gate.site, origin);
    assert.equal(gate.side, "target");
    assert(gate.offer && !gate.samples);
    assert.equal(windows(), "");
    const signIn = async offer => {
      const signedIn = once(gated, "signed-in", { signal: AbortSignal.timeout(15000) });
      const [session] = await Promise.all([
        invoke("storefront_access", { action: "start", offer }, "waiting-for-user"), signedIn,
      ]);
      return session.accessId;
    };
    const accessId = await signIn(gate.offer);
    assert.equal(windows(), "open ");
    // Even on one origin the public peer always uses an anonymous context.
    const same = { ...compare, accessId, referenceUrl: origin + "/public", widths: [390] };
    await invoke("compare", same, "ok");
    await invoke("compare", { ...same, referenceUrl: targetUrl, targetUrl: same.referenceUrl,
      region: "#inset", targetRegion: "#hero" }, "ok");
    assert.equal(publicReads, 2);
    assert.equal(leaks, 0);
    const beforeResize = resized;
    const first = await invoke("compare", { ...compare, accessId }, "ok");
    assert(resized > beforeResize);
    assert.deepEqual(first.widths, { reference: widths, target: widths });
    assert.deepEqual(first.loads, { reference: 1, target: 1 });
    const before = [requests, reads, { ...assets }];
    const detail = { targetUrl, referenceHandle: first.handle,
      detail: { element: "region0", property: "width", sample: "1100" } };
    await invoke("compare", detail, "reference-unavailable");
    const cached = await invoke("compare", { ...detail, accessId }, "ok");
    assert.deepEqual(cached.loads, { reference: 0, target: 0 });
    assert.equal(cached.referenceReads, 0);
    assert.equal(cached.detail.to, expected.width);
    assert.equal(cached.detail.owner.stylesheetHost, "cdn.fixture.test");
    assert.deepEqual([requests, reads, assets], before);
    const refresh = { referenceHandle: first.handle, targetRegion: "#inset", accessId };
    for (const [path, status, reason] of [
      ["/redirect", "unreliable", /redirect|origin/i],
      ["/no-cors", "unreliable", /layout|font/i],
      ["/404", "page-error", /404/],
    ]) {
      failure = path === "/no-cors" ? "cors" : undefined;
      const refused = await invoke("compare", { ...refresh, targetUrl: origin + path }, status);
      assert.match(refused.reason, reason);
      assert.match(refused.message, /existing signed-in browser/);
      assert(!refused.offer && !refused.handle && !refused.samples && !refused.lines);
      assert.equal(windows(), "open ");
      const unchanged = await invoke("compare", { ...detail, accessId }, "ok");
      assert.deepEqual(unchanged.loads, { reference: 0, target: 0 });
      assert.equal(unchanged.referenceReads, 0);
      assert.equal(unchanged.detail.to, expected.width);
    }
    const normalUrl = origin + "/normal";
    const normal = await invoke("compare", { ...refresh, targetUrl: normalUrl }, "ok");
    assert.deepEqual(normal.widths.target, widths);
    assert.deepEqual(normal.loads, { reference: 0, target: 1 });
    assert.equal(submits, 1);
    assert.equal(leaks, 0);
    console.log("PASS [PBT-43] one login covers a blocked redirect, no-CORS font, 404, cached detail and a normal page");
    failure = "redirect";
    await invoke("compare", { ...refresh, targetUrl: normalUrl }, "unreliable");
    failure = undefined;
    const reloaded = await invoke("compare", { ...detail, targetUrl: normalUrl, accessId }, "ok");
    assert.deepEqual(reloaded.loads, { reference: 0, target: 1 });
    assert.equal(reloaded.detail.to, expected.width);
    const sameOrigin = { url: origin + "/same", region: "#inset", widths: [390], accessId };
    const reference = await invoke("inspect", sameOrigin, "ok");
    failure = "cors";
    await invoke("inspect", sameOrigin, "unreliable");
    failure = undefined;
    await invoke("compare", { referenceHandle: reference.handle, targetUrl, accessId }, "reference-unavailable");
    console.log("PASS [PBT-44] asset failures invalidate affected captures and allow browser fallback");
    await invoke("inspect", { url: targetUrl, region: "#unavailable", widths: [390], accessId }, "page-error");
    const inspected = await invoke("inspect", { url: targetUrl, region: "#inset", widths, accessId }, "ok");
    assert.equal(inspected.loads, 1);
    assert.equal(inspected.samples["1100"].values.width, expected.width);
    assert.equal(inspected.samples["1100"].values.height, expected.height);
    assert(Object.values(assets).every(count => count > 1));
    assert.equal(submits, 1);
    assert.equal(mutations, 0);
    assert.equal(leaks, 0);
    console.log("PASS [PBT-43] isolated CDN CSS, font and image match anonymous layout and cached detail");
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
    for (const path of ["/expired", "/unauthorized", "/late-gate"]) {
      const retry = await invoke("inspect", { url: targetUrl, region: "main" }, "access-required");
      const id = await signIn(retry.offer);
      const page = { url: targetUrl, region: "#inset", widths: [390], accessId: id };
      const good = await invoke("compare", { ...compare, accessId: id, widths: [1100] }, "ok");
      const lost = await invoke("inspect", { ...page, url: origin + path }, "access-required");
      assert(!lost.offer && !lost.samples);
      await invoke("compare", { ...detail, referenceHandle: good.handle, accessId: id }, "access-unavailable");
      await invoke("compare", { referenceHandle: good.handle, targetUrl }, "reference-unavailable");
      assert.equal(leaks, 0);
    }
    assert.equal(windows(), "open closed ".repeat(6));
    assert.equal(submits, 4);
    console.log("PASS [PBT-42] same-origin redirects check the final page, login and 401 retire access");
    console.log("PASS [PBT-43] a gate appearing during an asset timeout retires cached detail");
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
