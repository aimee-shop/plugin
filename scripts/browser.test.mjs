// Fixture tests for the browser scripts, run in jsdom against a stub of the
// blocks inspect IIFE. The stub reads the data-aimee-* attributes the
// storefront renders; the real module replaces it when the bundle lands.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";

const read = (name) => readFileSync(new URL(`./browser/${name}`, import.meta.url), "utf8");

const STUB = `
  window.aimeeBlocksInspect = {
    inspectElement: function (el) {
      var chain = [];
      for (var n = el; n; n = n.parentElement) {
        if (n.dataset && n.dataset.aimeeBlockId) {
          chain.push({
            blockId: n.dataset.aimeeBlockId,
            blockType: n.dataset.aimeeBlockType,
            sectionId: n.dataset.aimeeSectionId || null,
            htmlId: n.id || null,
          });
        }
      }
      var root = el.closest("[data-aimee-source]");
      return {
        blocks: chain,
        source: root
          ? {
              source: root.dataset.aimeeSource,
              entryId: root.dataset.aimeeEntryId,
              collection: root.dataset.aimeeCollection,
              slug: root.dataset.aimeeSlug,
            }
          : null,
        url: location.href,
      };
    },
    snapshotStyles: function (el, opts) {
      return { tag: el.tagName.toLowerCase(), depth: opts.depth, nodes: el.querySelectorAll("*").length };
    },
    explainStyles: function (el) {
      return { "font-size": { origin: "style_field", value: getComputedStyle(el).fontSize } };
    },
  };
`;

const PAGE = `
<main class="aimee-blocks" data-aimee-source="entry" data-aimee-entry-id="e-1"
      data-aimee-collection="pages" data-aimee-slug="home">
  <div data-aimee-block-id="b-section" data-aimee-block-type="container" data-aimee-section-id="s-9">
    <div data-aimee-block-id="b-head" data-aimee-block-type="heading" id="heading-7f3a">
      <h2 class="aimee-heading">Free shipping on every order</h2>
    </div>
    <p>Other copy</p>
  </div>
</main>`;

// Objects built inside jsdom have another realm's prototypes.
const plain = (value) => JSON.parse(JSON.stringify(value));

function page() {
  const dom = new JSDOM(PAGE, { runScripts: "outside-only", url: "https://store.example/" });
  const { window } = dom;
  window.document.elementFromPoint = () => window.document.querySelector("h2");
  window.eval(STUB);
  window.eval(read("inspect-wrapper.js"));
  window.eval(read("style-wrapper.js"));
  return window;
}

const EXPECTED = {
  blocks: [
    { blockId: "b-head", blockType: "heading", sectionId: null, htmlId: "heading-7f3a" },
    { blockId: "b-section", blockType: "container", sectionId: "s-9", htmlId: null },
  ],
  source: { source: "entry", entryId: "e-1", collection: "pages", slug: "home" },
  url: "https://store.example/",
};

test("[PLGA-04] at(x, y) returns block, ancestors, section, htmlId and entry in one call", () => {
  assert.deepEqual(plain(page().aimeeInspect.at(10, 10)), EXPECTED);
});

test("[PLGA-04] el(selector) and text(str) resolve to the same block", () => {
  const w = page();
  assert.deepEqual(plain(w.aimeeInspect.el("h2")), EXPECTED);
  assert.deepEqual(plain(w.aimeeInspect.text("free  SHIPPING")), EXPECTED);
  assert.equal(w.aimeeInspect.text("no such text"), null);
});

test("[PLGA-04] pick() outlines on hover and records the clicked element in window.__aimeePick", () => {
  const w = page();
  const h2 = w.document.querySelector("h2");
  w.aimeeInspect.pick();
  h2.dispatchEvent(new w.MouseEvent("mouseover", { bubbles: true }));
  assert.ok(w.document.querySelector("[data-aimee-pick-outline]"));
  h2.dispatchEvent(new w.MouseEvent("click", { bubbles: true, cancelable: true }));
  assert.equal(w.document.querySelector("[data-aimee-pick-outline]"), null);
  assert.deepEqual(plain(w.__aimeePick.inspect), EXPECTED);
  assert.equal(w.document.querySelector(w.__aimeePick.selector), h2);
  assert.deepEqual(plain(w.__aimeePick.style), { tag: "h2", depth: 2, nodes: 0 });
});

test("[PLGA-12] snapshot accepts an element, a selector or a pick result", () => {
  const w = page();
  const h2 = w.document.querySelector("h2");
  assert.deepEqual(plain(w.aimeeStyle.snapshot(h2)), { tag: "h2", depth: 2, nodes: 0 });
  assert.deepEqual(plain(w.aimeeStyle.snapshot("main", { depth: 3 })), { tag: "main", depth: 3, nodes: 4 });
  assert.equal(w.aimeeStyle.snapshot({ selector: "p" }).tag, "p");
  assert.throws(() => w.aimeeStyle.snapshot(".missing"), /no element/);
});

test("[PLGA-37] explain returns the origin per property", () => {
  const out = page().aimeeStyle.explain("h2");
  assert.equal(out["font-size"].origin, "style_field");
});
