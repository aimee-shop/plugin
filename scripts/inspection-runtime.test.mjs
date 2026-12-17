import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import { strFromU8, unzipSync } from "fflate";

const files = unzipSync(readFileSync(new URL("../aimee-shop/aimee-inspection.mcpb", import.meta.url)));
const { platform_overrides: platforms } = JSON.parse(strFromU8(files["manifest.json"])).server.mcp_config;
const { version, targets } = JSON.parse(readFileSync(new URL("./inspection-release.json", import.meta.url)));
const digest = data => createHash("sha256").update(data).digest("hex");
const shell = { skip: process.platform === "win32" };

function put(path, contents) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, contents, { mode: 0o700 });
}

// Operate only on a disposable extracted copy. Keep all test seams, mock
// transport and fixture pins outside the distributed launchers.
function fixture(t, arch = "arm64") {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "inspection test ")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const project = join(root, "project");
  const home = join(root, "user home");
  let bundle = join(root, "plugin 1");
  const log = join(root, "downloads");
  const target = targets["darwin-" + arch];
  const cache = join(home, "Library/Caches/shop.aimee.inspection", version, "darwin-" + arch, "node");
  const binary = "#!/bin/sh\nprintf 'verified '\n/bin/cat\n";
  const archive = join(root, "archive");
  put(join(root, target.member), binary);
  execFileSync("/usr/bin/tar", ["-cf", archive, "-C", root, target.member]);
  const curl = join(root, "curl");
  put(curl, '#!/bin/sh\nprintf "%s\\n" "$*" >> "' + log + '"\n' +
    'while [ "$1" != --output ]; do shift; done\n' +
    '/bin/cp "' + archive + '" "$2"\nprintf 200\n');
  put(join(project, "node"), '#!/bin/sh\necho unsafe >> "' + log + '"\n');
  put(join(bundle, "runtime/probe.cjs"), files["runtime/probe.cjs"]);
  put(join(bundle, "server/index.cjs"),
    "exports.createInspectionServer = () => {}; if (require.main === module) process.stdin.pipe(process.stdout);");
  // macOS 13 and 14 require a lock file and a command. Reject the newer
  // descriptor form even when the test host accepts it, then take a real lock.
  const lockf = join(root, "lockf");
  put(lockf, '#!/bin/sh\n[ "$#" -ge 5 ] && [ "$1 $2 $3" = "-k -t 40" ] || exit 64\n' +
    (process.platform === "linux" ? 'shift 3\nexec /usr/bin/flock -w 40 "$@"\n' : 'exec /usr/bin/lockf "$@"\n'));
  let source = strFromU8(files["runtime/mac.sh"])
    .replace("/usr/bin/lockf", '"' + lockf + '"')
    .replaceAll("/opt/homebrew", "/nonexistent").replaceAll("/usr/local", "/nonexistent")
    .replace("/usr/bin/curl", '"' + curl + '"')
    .replace("$(/usr/bin/uname -m)", arch === "arm64" ? "arm64" : "x86_64")
    .replace("/usr/sbin/sysctl -in sysctl.proc_translated", "printf 0")
    .replace(target.archive, digest(readFileSync(archive))).replace(target.executable, digest(binary));
  if (process.platform === "linux") {
    source = source.replace("/usr/bin/shasum -a 256", "/usr/bin/sha256sum");
  }
  const start = (path = "/nonexistent", edit = value => value) => {
    const { command, args } = platforms.darwin;
    const expanded = args.map(value => value.replace("${__dirname}", bundle));
    const script = edit(source);
    if (!existsSync(expanded[0]) || readFileSync(expanded[0], "utf8") !== script) put(expanded[0], script);
    const task = promisify(execFile)(command, expanded, {
      cwd: project, env: { HOME: home, PATH: path }, timeout: 12000,
    });
    task.child.stdin.on("error", () => {});
    return task;
  };
  const launch = async (path, edit) => {
    const task = start(path, edit);
    task.child.stdin.end("protocol\n");
    const result = await task;
    assert.equal(result.stderr, "");
    return result.stdout;
  };
  const attempts = () => existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : [];
  const upgrade = () => {
    renameSync(bundle, join(root, "plugin 2"));
    bundle = join(root, "plugin 2");
  };
  return { root, cache, binary, home, project, curl, lockf, target, archive, start, launch, attempts, upgrade };
}

test("[PBT-52] PATH and GUI installs beat cache, skipping incompatible and project candidates offline", shell, async t => {
  const f = fixture(t);
  put(f.cache, f.binary);
  const old = join(f.root, "old");
  put(join(old, "node"), "#!/bin/sh\necho noise\nexit 0\n");
  const path = join(f.root, "installed node");
  const wrapper = '#!/bin/sh\nexec "' + process.execPath + '" "$@"\n';
  put(join(path, "node"), wrapper);
  assert.equal(await f.launch(["", ".", f.project, old, path].join(":")), "protocol\n");
  put(join(f.home, ".nvm/versions/node/v24.0.0/bin/node"), wrapper);
  assert.equal(await f.launch(), "protocol\n");
  assert.deepEqual(f.attempts(), []);
});

test("[PBT-53] macOS 13/14 lockf allows concurrent starts and offline reuse while the server runs", shell, async t => {
  const f = fixture(t);
  const first = f.start();
  try {
    const ready = Promise.race([once(first.child.stdout, "data"), first]);
    const [, result] = await Promise.all([ready, f.launch()]);
    assert.equal(result, "verified protocol\n");
    put(f.curl, "#!/bin/sh\nexit 1\n");
    assert.equal(await f.launch(), "verified protocol\n");
    assert.equal(first.child.exitCode, null);
  } finally {
    first.child.stdin.end("protocol\n");
    assert.deepEqual(await first, { stdout: "verified protocol\n", stderr: "" });
  }
  f.upgrade();
  assert.equal(await f.launch(), "verified protocol\n");
  assert.equal(f.attempts().length, 1);
  assert.ok(f.attempts()[0].endsWith(f.target.url));
  assert.match(f.attempts()[0], /-q .*--proto =https .*--max-time 30 --max-filesize \d+/);
});

test("[PBT-53] Intel repairs corrupt cache despite interrupted staging and ignores an abandoned lock file", shell, async t => {
  const f = fixture(t, "x64");
  put(f.cache, "#!/bin/sh\necho unsafe\n");
  put(join(dirname(f.cache), "stage.stale/node"), "partial");
  put(join(dirname(f.cache), "lock"), "");
  assert.equal(await f.launch(), "verified protocol\n");
  assert.ok(f.attempts()[0].endsWith(f.target.url));
  assert.equal(readFileSync(f.cache, "utf8"), f.binary);
});

test("[PBT-54] reject a corrupt archive and an unverified executable before publication", shell, async t => {
  const f = fixture(t);
  await assert.rejects(f.launch(undefined, source => source.replace(digest(f.binary), "bad")), { code: 1 });
  put(f.archive, "partial");
  await assert.rejects(f.launch(), { code: 1 });
  assert.equal(f.attempts().length, 2);
  assert.equal(existsSync(f.cache), false);
});

test("[PBT-54] lock timeout prevents both download and cached execution", shell, async t => {
  const f = fixture(t);
  put(f.lockf, "#!/bin/sh\nexit 75\n");
  await assert.rejects(f.launch(), { code: 1, stdout: "" });
  put(f.cache, f.binary);
  await assert.rejects(f.launch(), { code: 1, stdout: "" });
  assert.deepEqual(f.attempts(), []);
});

test("[PBT-55] blocked, timed out and redirected downloads fail once without leaking paths", shell, async t => {
  const f = fixture(t);
  const curl = readFileSync(f.curl, "utf8");
  for (const failure of ["exit 7", "exit 28", "printf 302"]) {
    put(f.curl, curl.replace("printf 200", failure));
    await assert.rejects(f.launch(), error => error.code === 1 && error.stdout === "" &&
      error.stderr === "Local inspection could not start. Use available browser checks.\n");
  }
  assert.equal(f.attempts().length, 3);
  assert.equal(existsSync(f.cache), false);
});

test("[PBT-52] a hung probe cannot consume stdio or prevent the next candidate", shell, async t => {
  const f = fixture(t);
  const slow = join(f.root, "slow");
  put(join(slow, "node"), "#!/bin/sh\nexec /bin/sleep 30\n");
  put(join(f.root, "next/node"), '#!/bin/sh\nexec "' + process.execPath + '" "$@"\n');
  assert.equal(await f.launch(slow + ":" + join(f.root, "next")), "protocol\n");
  assert.deepEqual(f.attempts(), []);
});

test("[PBT-53] translated Mac selects native arm64 and unknown CPUs never fetch", shell, async t => {
  const f = fixture(t);
  await assert.rejects(f.launch(undefined, s => s.replace("arch=arm64", "arch=unsupported")), { code: 1 });
  assert.deepEqual(f.attempts(), []);
  assert.equal(await f.launch(undefined, s => s.replace("arch=arm64", "arch=x86_64").replace("printf 0", "printf 1")),
    "verified protocol\n");
  assert.equal(f.attempts().length, 1);
  assert.ok(f.attempts()[0].endsWith(f.target.url));
});

test("[PBT-54] Windows runs a pinned launcher with no script host or runtime payload", () => {
  const { command, args } = platforms.win32;
  assert.equal(command, "${__dirname}/runtime/launcher.exe");
  assert.deepEqual(args, []);
  const source = readFileSync(new URL("./inspection-windows.cs", import.meta.url), "utf8")
    .replaceAll("@version@", version)
    .replace(/@win-x64\.(\w+)@/g, (_, field) => targets["win-x64"][field]);
  const pin = readFileSync(new URL("./inspection-windows.sha256", import.meta.url), "utf8").trim();
  assert.equal(createHash("sha256").update(source).update(files["runtime/launcher.exe"]).digest("hex"), pin);
  assert.match(source, /AllowAutoRedirect = false/);
  assert.match(source, /MaxResponseContentBufferSize = \d+/);
  assert.match(source, /TimeSpan.FromSeconds\(30\)/);
  assert.match(source, /Verified\(archive,[\s\S]*entry.CopyTo[\s\S]*Verified\(file, BinaryHash[\s\S]*File.Move/);
});
