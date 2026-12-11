// Tests for the shipped browser scripts, run in jsdom against the real
// bundled @aimee.shop/blocks inspect module. The page fixture carries the
// data-aimee-* attributes the storefront renders.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { SCRIPTS_DIR, staleBrowserScripts } from "./build-browser-scripts.mjs";

const script = (name) => readFileSync(`${SCRIPTS_DIR}/${name}`, "utf8");

const PAGE = `
<style>
  .aimee-heading { font-size: 20px; }
  h2.aimee-heading { font-size: 40px; letter-spacing: 1px; }
</style>
<main class="aimee-blocks" data-aimee-source="entry" data-aimee-entry-id="e-1"
      data-aimee-collection="pages" data-aimee-slug="home">
  <div data-aimee-block-id="b-section" data-aimee-block-type="container" data-aimee-section-id="s-9">
    <div data-aimee-block-id="b-head" data-aimee-block-type="heading" id="heading-7f3a">
      <h2 class="aimee-heading" style="color: rgb(255, 0, 0)">Free shipping on every order</h2>
    </div>
    <p>Other copy</p>
  </div>
</main>`;

// Objects built inside jsdom have another realm's prototypes.
const plain = (value) => JSON.parse(JSON.stringify(value));

function page(...scripts) {
  const dom = new JSDOM(PAGE, { runScripts: "outside-only", url: "https://store.example/" });
  const { window } = dom;
  window.document.elementFromPoint = () => window.document.querySelector("h2");
  // jsdom's rule style objects lack item(), which every browser has.
  const ruleStyle = Object.getPrototypeOf(window.document.styleSheets[0].cssRules[0].style);
  ruleStyle.item ??= function (i) {
    return this[i] ?? "";
  };
  for (const name of scripts) window.eval(script(name));
  return window;
}

const EXPECTED = {
  blocks: [
    { blockId: "b-head", blockType: "heading", htmlId: "heading-7f3a" },
    { blockId: "b-section", blockType: "container", sectionId: "s-9" },
  ],
  source: { source: "entry", entryId: "e-1", collection: "pages", slug: "home" },
  url: "https://store.example/",
};

test("shipped scripts are current with the pinned blocks package", () => {
  assert.deepEqual(staleBrowserScripts(), []);
});

test("[PLGA-04] at(x, y) returns block, ancestors, section, htmlId and entry in one call", () => {
  const w = page("aimee-inspect.js");
  assert.deepEqual(plain(w.aimeeInspect.at(10, 10)), EXPECTED);
});

test("[PLGA-04] el(selector) and text(str) resolve to the same block", () => {
  const w = page("aimee-inspect.js");
  assert.deepEqual(plain(w.aimeeInspect.el("h2")), EXPECTED);
  assert.deepEqual(plain(w.aimeeInspect.text("free  SHIPPING")), EXPECTED);
  assert.equal(w.aimeeInspect.text("no such text"), null);
});

test("[PLGA-04] pick() outlines on hover and records the clicked element in window.__aimeePick", () => {
  const w = page("aimee-style.js", "aimee-inspect.js");
  const h2 = w.document.querySelector("h2");
  w.aimeeInspect.pick();
  h2.dispatchEvent(new w.MouseEvent("mouseover", { bubbles: true }));
  assert.ok(w.document.querySelector("[data-aimee-pick-outline]"));
  h2.dispatchEvent(new w.MouseEvent("click", { bubbles: true, cancelable: true }));
  assert.equal(w.document.querySelector("[data-aimee-pick-outline]"), null);
  assert.deepEqual(plain(w.__aimeePick.inspect), EXPECTED);
  assert.equal(w.document.querySelector(w.__aimeePick.selector), h2);
  assert.equal(w.__aimeePick.style.root.tag, "h2");
});

test("[PLGA-04] pick() on a page without Aimee blocks returns a selector and no blocks", () => {
  const w = page("aimee-inspect.js");
  const p = w.document.querySelector("p");
  w.document.body.insertAdjacentHTML("beforeend", "<section><span>x</span></section>");
  const span = w.document.querySelector("span");
  w.aimeeInspect.pick();
  span.dispatchEvent(new w.MouseEvent("click", { bubbles: true, cancelable: true }));
  assert.equal(w.document.querySelector(w.__aimeePick.selector), span);
  assert.deepEqual(plain(w.__aimeePick.inspect.blocks), []);
  assert.equal(w.__aimeePick.style, null);
  assert.ok(p);
});

test("[PLGA-12] snapshot returns a summary for an element and its descendants, by element, selector or pick", () => {
  const w = page("aimee-style.js");
  const snap = plain(w.aimeeStyle.snapshot("main", { depth: 3 }));
  assert.equal(snap.root.tag, "main");
  assert.equal(snap.truncated, false);
  const heading = JSON.stringify(snap).match(/\{"tag":"h2","text":"Free shipping on every order".*?"styles":(\{.*?\})/);
  assert.equal(JSON.parse(heading[1])["font-size"], "40px");
  assert.equal(w.aimeeStyle.snapshot(w.document.querySelector("h2")).root.tag, "h2");
  assert.equal(w.aimeeStyle.snapshot({ selector: "p" }).root.tag, "p");
  assert.throws(() => w.aimeeStyle.snapshot(".missing"), /no element/);
});

test("[PLGA-12] snapshot caps the summary at 25 nodes", () => {
  const w = page("aimee-style.js");
  w.document.body.insertAdjacentHTML(
    "beforeend",
    `<ul id="many">${"<li>item</li>".repeat(40)}</ul>`,
  );
  const snap = w.aimeeStyle.snapshot("#many", { depth: 1 });
  assert.ok(snap.count <= 25);
  assert.equal(snap.truncated, true);
});

test("[PLGA-37] explain labels the origin of each property, with file and selector for storefront CSS", () => {
  const w = page("aimee-style.js");
  const { properties } = plain(w.aimeeStyle.explain("h2"));
  const by = Object.fromEntries(properties.map((p) => [p.property, p]));
  assert.equal(by["font-size"].value, "40px");
  assert.equal(by["font-size"].origin, "storefront_unlayered");
  assert.equal(by["font-size"].selector, "h2.aimee-heading");
  assert.ok(by["font-size"].file);
  assert.equal(by["color"].computed.length > 0, true);
});
