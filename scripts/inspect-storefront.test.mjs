import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const packages = ["aimee-shop", ...["agent-plugins", "grok", "openai"].map((name) => `dist/${name}/aimee-shop`)];
const read = (pkg, file) =>
  readFileSync(new URL(`../${pkg}/skills/${file}`, import.meta.url), "utf8").replace(/\s+/g, " ");
const discovery = read("aimee-shop", "inspect-storefront/SKILL.md");
const item = (label) => {
  const result = discovery.split(" - ").find((line) => line.startsWith(`**${label}.**`));
  assert.ok(result, label);
  return result;
};

test("[SPG-01] signed-in header findings identify owners and gaps without side effects", () => {
  assert.match(discovery, /Never edit files, save a project note, change store data, call `sdk_write` or `sdk_destructive`, or submit feedback/);
  assert.match(discovery, /one short paragraph per region.*Owner.*CMS source.*code file, or unknown.*Evidence.*Unverified/);
  assert.match(discovery, /integration first for each region.*Aimee React renderer.*custom renderer.*another CMS.*commerce only/);
  assert.match(item("CMS header"), /navigation menu.*Style field.*catalog and deployed support.*email fallback/);
  assert.match(item("Custom header"), /menu `account`.*AccountHeader\.tsx.*local styles.*Do not add an unused CMS section.*unverified/);
  assert.match(item("External CMS header"), /another CMS.*local styles.*Leave Aimee navigation alone/);
});

test("[SPG-02] a two-app workspace with a stale note narrows reads by route and configuration", () => {
  assert.match(discovery, /only within an authorized workspace.*requests storefront development or inspection.*without a folder selection prompt/);
  assert.match(discovery, /Never read `\.env` files, secrets or credential files\. Never run broad scans or open unrelated folders/);
  assert.match(discovery, /monorepo narrow by route and configuration.*Ask which app only if two plausible targets would change the answer/);
  assert.match(discovery, /manifest.*route or layout.*data loader.*registry and nearby styles.*note may be stale.*Prefer direct evidence/);
});

// Check the shipped routing instructions, not a simulated model's tool trace.
test("[SPG-03] header spacing routes by access and unrelated comparisons skip both skills", () => {
  for (const pkg of packages) {
    const inspect = read(pkg, "inspect-storefront/SKILL.md");
    const content = read(pkg, "content/SKILL.md");
    const build = read(pkg, "build-storefront/SKILL.md");
    const projectTrigger = inspect.split("---")[1];
    const storeTrigger = content.split("---")[1];
    assert.match(projectTrigger, /storefront project.*How is this storefront wired.*app controls the header spacing/);
    assert.match(build, /existing app.*`inspect-storefront` skill.*inspection alone, stop.*Skip setup and the progress file/);
    assert.match(storeTrigger, /Aimee storefront edits.*read-only.*Load before inspecting the storefront or reading its CMS/);
    assert.match(inspect, /store-side diagnosis.*invoke the `content` skill[^.]*before any store read or page inspection/);
    assert.match(inspect, /Before \*\*any\*\* store read, invoke the `content` skill.*reads only.*whoami.*set_scope/);
    assert.match(content, /Never read secrets, credentials, project source.*only findings already supplied by the `inspect-storefront` skill/);
    for (const trigger of [projectTrigger, storeTrigger]) {
      assert.match(trigger, /Skip unrelated (website )?comparisons/);
    }
    assert.match(inspect, /unrelated website comparison, use no Aimee skills or tools/);
  }
});

test("[SPG-04] four access cases bound the evidence and a menu rename bypasses project reads", () => {
  assert.match(item("Store only"), /menu, entry, template, section or styles.*header spacing.*bundled inspection.*browser workflow.*code consumers unverified.*label and spacing as unknown/);
  assert.match(item("Project only"), /file and binding.*no store calls.*live values, catalog support and deployment unverified/);
  assert.match(item("Both"), /scoped source.*consumes it.*local branch, pending draft and deployed output/);
  assert.match(item("Neither"), /ownership unknown.*snippet.*campaign copy.*app code.*Do not scaffold/);
  assert.match(discovery, /menu rename use `content` alone.*scoped menu by handle.*Skip project, browser and block lookups/);
  assert.match(read("aimee-shop", "content/SKILL.md"), /menu-only edits use `cms.navigation.list` and `cms.navigation.getTree`, with no block lookup/);
});

test("[SPG-12] all packages work without a note or checkout and state hook rules in skill text", () => {
  for (const pkg of packages) {
    const inspect = read(pkg, "inspect-storefront/SKILL.md");
    assert.match(inspect, /No setup, prior chat, project note, framework or renderer is required/);
    assert.match(inspect, /Store only.*Neither.*Do not scaffold or require a connection/);
    assert.match(read(pkg, "content/SKILL.md"), /Load this skill before CMS or theme writes.*cms.entries.check.*later edit makes both stale/);
    assert.match(read(pkg, "content/references/composition.md"), /cms.entries.addBlock.*data.parentBlockId.*data.slotIndex.*data.expectedSlotRevision.*options.catalogRevision.*Require support/);
    assert.match(read(pkg, "content/references/publish-checks.md"), /Before anything that makes an entry live.*cms.entries.check.*for each entry.*query.version: "draft"/);
  }
});
