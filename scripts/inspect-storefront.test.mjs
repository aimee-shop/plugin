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

test("[SPG-05] packaged job guides preserve scoped reads and nested draft checks", () => {
  for (const pkg of packages) {
    const core = read(pkg, "content/SKILL.md");
    const ref = (name) => read(pkg, `content/references/${name}.md`);
    for (const [name, rule] of [
      ["pages", /collection and slug.*cms.contentTypes.list.*cms.entries.getDraft/],
      ["templates", /category assignments.*pageTemplateId.*cms.pageTemplates.listDefaults.*assigned templates/],
      ["composition", /data.slotIndex.*data.expectedSlotRevision.*options.catalogRevision.*Never replay.*Read back the draft.*untouched siblings/],
      ["style-mapping", /complete pending stylesheet/],
      ["target", /Confirm the entry or section/],
      ["block-parts", /@aimee\.shop\/blocks/],
    ]) {
      assert.ok(core.includes(`references/${name}.md`), name);
      assert.match(ref(name), rule);
    }
  }
});

test("[SPG-06] shared edits disclose CMS and code impact even for a menu rename", () => {
  for (const pkg of packages) {
    const target = read(pkg, "content/references/target.md");
    assert.match(target, /Before approval.*material impact, CMS placements and known code consumers from discovery/);
    assert.match(target, /Without project evidence say code consumers are unknown.*rename needs one line.*custom header.*usage can miss/);
    assert.match(target, /cms\.entries\.usage.*assignments.*even for zero usage/);
    assert.match(target, /block cannot be referenced across entries.*section cannot reference another section/);
  }
});

test("[SPG-07] signed-in menu changes follow verified regional bindings", () => {
  for (const pkg of packages) {
    const core = read(pkg, "content/SKILL.md");
    assert.match(core, /each region verify content, layout, style and behavior separately.*ownership\.md.*Proceed with verified parts and report unknowns/);
    const guide = read(pkg, "content/references/ownership.md");
    assert.match(guide, /site-wide regardless of usage counts.*discovery or rendered evidence.*consumption is unverified/);
    const cases = guide.split(" - ");
    for (const [label, expected] of [
      ["CMS header", /assigned section.*referenced menu.*navigation.*Style.*catalog and deployed renderer.*session/],
      ["Custom header", /menu by handle.*only the link.*host component.*Skip section edits/],
      ["External CMS header", /point to those owners.*Skip Aimee reads and writes/],
      ["Store only", /menu edit after approval.*unverified.*Never scan source/],
    ]) {
      assert.match(cases.find((line) => line.startsWith(label)) ?? "", expected, label);
    }
    const app = read(pkg, "build-storefront/SKILL.md").split("## Existing app")[1].split("## New Next.js")[0];
    assert.match(app, /getNavigation.*getContent.*resolvePageTemplate.*None requires React/);
    assert.doesNotMatch(app, /NEXT_PUBLIC|npm ci|test-checkout/);
  }
});

test("[SPG-08] optional notes require a single proposal and consent for the selected app", () => {
  for (const pkg of packages) {
    const inspect = read(pkg, "inspect-storefront/SKILL.md");
    const build = read(pkg, "build-storefront/SKILL.md");
    const note = read(pkg, "inspect-storefront/references/project-note.md");
    assert.ok(inspect.includes("(references/project-note.md)"), pkg);
    assert.ok(build.includes("(../inspect-storefront/references/project-note.md)"), pkg);
    assert.match(inspect, /Show the proposal once.*Never save it here, even with consent/);
    assert.match(build, /Offer once.*Reuse any proposal from inspection.*Save only with explicit consent to the exact text and destination/);
    assert.doesNotMatch(read(pkg, "content/SKILL.md"), /project[- ]note|CLAUDE\.md|AGENTS\.md/i);

    assert.match(note, /With no note, proceed as usual/);
    assert.match(note, /developer session with project access.*lasting decision or an explicit correction.*once across inspection and build.*declined or unanswered.*without asking again/);
    assert.match(note, /Never offer or save a note from the content skill.*merchant without a repo.*only a plain text summary.*Do not look for files or ask to save/);
    assert.match(note, /Cowork give text to paste into project instructions.*Do not edit files/);
    assert.match(note, /two-app workspace.*route and configuration.*scoped to that app.*Leave the other app alone/);
    assert.match(note, /both `CLAUDE\.md` and `AGENTS\.md`.*native file.*`CLAUDE\.md` in Claude Code.*`AGENTS\.md` in Codex.*Omit guidance already in the other file/);
    assert.match(note, /Only build-storefront with write access may save.*wait for explicit consent.*new file or correction.*keep all other text intact/);
    assert.match(note, /apps\/shop.*CMS owns menu links.*App code owns the drawer.*space-sm.*Verify the active store before editing/);
    assert.match(note, /Exclude store and tenant IDs, catalog snapshots, credentials, customer data, approvals and preview links.*Never copy resume state from `\.aimee\/build-storefront-progress\.json`/);
  }
});

test("[SPG-09] obsolete CMS spacing guidance yields to live evidence without relaxing safeguards", () => {
  for (const pkg of packages) {
    const note = read(pkg, "inspect-storefront/references/project-note.md");
    assert.match(note, /Skill and hook rules always win.*cannot change approval, draft, check, preview, publish or scope rules/);
    assert.match(note, /Live evidence wins.*header spacing to the CMS.*current header uses local styles.*explain the conflict.*cite the component and propose a correction/);
    assert.match(note, /Never turn a one-off workaround into a rule/);
    for (const skill of ["inspect-storefront", "build-storefront"]) {
      assert.match(read(pkg, `${skill}/SKILL.md`), /live evidence and skill and hook rules take precedence.*note guide.*conflicts/i);
    }
  }
});

test("[SPG-10] review gates renderer checks by region across five storefront designs", () => {
  for (const pkg of packages) {
    const guide = read(pkg, "inspect-storefront/SKILL.md").split("## Review examples")[1];
    assert.ok(guide, pkg);
    assert.match(guide, /any framework.*Next.js settings only to Next.js.*Always check server-only keys, checkout, WCAG 2.2 AA and app manifests/);
    assert.match(guide, /each region.*only where the region renders through `@aimee.shop\/blocks`/);
    const examples = guide.split(" - **");
    for (const [label, expected] of [
      ["Aimee renderer", /entry blocks.*BlockRenderer\.components.*stylesheet.*entryHasOwnH1.*serializeJsonLd.*fallback heading.*entry title/],
      ["Custom renderer", /Aimee CMS sections.*Skip renderer checks.*script injecting.*product page template/],
      ["Commerce only", /cart reads prices.*Skip renderer checks and CMS warnings/],
      ["Another CMS", /external CMS.*installs blocks.*Skip renderer checks and CMS warnings/],
      ["Mixed app", /Only the header.*menu .*Warn on fallback links.*Leave the code-owned footer links alone.*Skip renderer checks/],
    ]) {
      const example = examples.find((line) => line.startsWith(label + ".**"));
      assert.match(example, expected, pkg + " " + label);
    }
  }
});

test("[CMSF-05] both reviewers trace the same CMS value before warning on overrides or fallbacks", () => {
  for (const pkg of ["aimee-shop", "dist/grok/aimee-shop"]) {
    const agent = read(pkg, "../agents/aimee-code-reviewer.md");
    assert.match(agent, /Report findings only.*First call the `inspect-storefront` skill.*Identify the framework, then classify each affected region.*optional project note.*Live evidence wins/);
    assert.match(agent, /Always check SDK key handling, checkout, WCAG 2.2 AA and app manifests.*Blocks only where it renders through `@aimee.shop\/blocks`/);
    assert.match(agent, /including through a custom renderer.*Stay silent on intentionally code-owned, commerce-only and other-CMS regions unless there is evidence of an architectural violation/);
    assert.match(agent, /Next.js only.*Blocks \(only for regions using the Aimee renderer\).*BlockRenderer\.components.*stylesheet.*entryHasOwnH1.*serializeJsonLd/);
    assert.match(agent, /Warn only when a region reads Aimee CMS and also hardcodes or keeps a fallback copy of that same content.*name the CMS place.*menu.*script.*product page template/);
  }
});
