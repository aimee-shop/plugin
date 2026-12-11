// aimeeInspect: finds the CMS block behind a page element. Wraps
// window.aimeeBlocksInspect (the @aimee.shop/blocks/inspect IIFE), which does
// the attribute reading. This file adds the lookups by point, selector and
// text, and the click picker. Run it after the IIFE in the same page.
(function () {
  var blocks = window.aimeeBlocksInspect;
  if (!blocks || typeof blocks.inspectElement !== "function") {
    throw new Error("aimeeBlocksInspect is not loaded; use the bundled aimee-inspect.js");
  }

  var normalize = function (s) {
    return String(s).replace(/\s+/g, " ").trim().toLowerCase();
  };

  // The block chain and source from the blocks module, plus the page URL.
  var lookup = function (element) {
    if (!element) return null;
    var found = blocks.inspectElement(element);
    return { blocks: found.blocks, source: found.source, url: location.href };
  };

  // Shortest selector that finds the element again: an id, or a tag path.
  var selectorFor = function (element) {
    if (element.id) return "#" + CSS.escape(element.id);
    var parts = [];
    for (var node = element; node && node.nodeType === 1 && node !== document.body; node = node.parentElement) {
      var tag = node.tagName.toLowerCase();
      var same = Array.prototype.filter.call(node.parentElement.children, function (c) {
        return c.tagName === node.tagName;
      });
      parts.unshift(same.length > 1 ? tag + ":nth-of-type(" + (same.indexOf(node) + 1) + ")" : tag);
    }
    return "body > " + parts.join(" > ");
  };

  var at = function (x, y) {
    return lookup(document.elementFromPoint(x, y));
  };

  var el = function (selector) {
    return lookup(document.querySelector(selector));
  };

  // The deepest element whose text contains the string.
  var text = function (query) {
    var needle = normalize(query);
    var found = null;
    var all = document.body.querySelectorAll("*");
    for (var i = 0; i < all.length; i++) {
      var node = all[i];
      if (/^(script|style|noscript)$/i.test(node.tagName)) continue;
      if (normalize(node.textContent).indexOf(needle) === -1) continue;
      if (!found || found.contains(node)) found = node;
    }
    return lookup(found);
  };

  var cancelPick = null;

  // Outlines the element under the pointer and records the next click in
  // window.__aimeePick: { selector, inspect, style }. On a site without Aimee
  // blocks, inspect has no blocks and selector plus style are what matter.
  var pick = function () {
    if (cancelPick) cancelPick();
    window.__aimeePick = null;
    var outline = document.createElement("div");
    outline.setAttribute("data-aimee-pick-outline", "");
    outline.style.cssText =
      "position:fixed;pointer-events:none;z-index:2147483647;outline:2px solid #0066f7;background:rgba(0,102,247,.12)";
    document.body.appendChild(outline);

    var over = function (event) {
      var r = event.target.getBoundingClientRect();
      outline.style.left = r.left + "px";
      outline.style.top = r.top + "px";
      outline.style.width = r.width + "px";
      outline.style.height = r.height + "px";
    };
    var click = function (event) {
      event.preventDefault();
      event.stopPropagation();
      var target = event.target;
      var style = window.aimeeStyle ? window.aimeeStyle.snapshot(target, { depth: 2 }) : null;
      window.__aimeePick = { selector: selectorFor(target), inspect: lookup(target), style: style };
      cancelPick();
    };
    cancelPick = function () {
      document.removeEventListener("mouseover", over, true);
      document.removeEventListener("click", click, true);
      outline.remove();
      cancelPick = null;
    };
    document.addEventListener("mouseover", over, true);
    document.addEventListener("click", click, true);
    return "Waiting for a click. Read window.__aimeePick after it.";
  };

  window.aimeeInspect = { at: at, el: el, text: text, pick: pick };
})();
