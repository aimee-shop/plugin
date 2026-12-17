import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { unzipSync } from "fflate";

// Compile only when refreshing pins or changing Windows source. The committed
// MCPB stores the small managed launcher. It uses Windows' .NET Framework.
function windowsLauncher(root, source) {
  const name = "runtime/launcher.exe";
  const pin = join(root, "scripts/inspection-windows.sha256");
  const refresh = process.argv.indexOf("--refresh-launcher");
  let bytes;
  if (refresh !== -1) {
    const [compiler, references] = process.argv.slice(refresh + 1);
    const output = join(root, ".public-pack");
    mkdirSync(output, { recursive: true });
    writeFileSync(join(output, "launcher.cs"), source);
    const assemblies = ["mscorlib", "System", "System.Core", "System.IO.Compression",
      "System.Net.Http"];
    execFileSync("dotnet", [compiler, "-nologo", "-nostdlib", "-deterministic", "-optimize+",
      ...assemblies.map(a => "-reference:" + join(references, a + ".dll")), "launcher.cs"],
    { cwd: output, stdio: "inherit" });
    bytes = readFileSync(join(output, "launcher.exe"));
  } else {
    const bundle = readFileSync(join(root, "aimee-shop/aimee-inspection.mcpb"));
    bytes = unzipSync(bundle, { filter: entry => entry.name === name })[name];
  }
  if (!bytes) throw new Error("Missing inspection launcher");
  const digest = createHash("sha256").update(source).update(bytes).digest("hex") + "\n";
  if (refresh !== -1) writeFileSync(pin, digest);
  if (readFileSync(pin, "utf8") !== digest) throw new Error("Stale or changed inspection launcher");
  return bytes;
}

export function inspectionRuntime(root) {
  const read = name => readFileSync(join(root, "scripts", name));
  const { version, targets } = JSON.parse(read("inspection-release.json"));
  function render(file) {
    return read(file).toString().replace(/@([\w.-]+)@/g, (_, key) => {
      if (key === "version") return version;
      const [target, field] = key.split(".");
      const value = targets[target][field];
      if (!value) throw new Error("Missing inspection release pin " + key);
      return String(value);
    });
  }
  return {
    "runtime/LICENSE": read("node-LICENSE"),
    "runtime/probe.cjs": read("inspection-probe.cjs"),
    "runtime/mac.sh": Buffer.from(render("inspection-mac.sh")),
    "runtime/launcher.exe": windowsLauncher(root, render("inspection-windows.cs")),
  };
}
