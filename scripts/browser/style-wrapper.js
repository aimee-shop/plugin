// aimeeStyle: normalized style summary and style origins for an element.
// Wraps window.aimeeBlocksInspect (the @aimee.shop/blocks/inspect IIFE).
// Run it after the IIFE in the same page.
(function () {
  var blocks = window.aimeeBlocksInspect;
  if (!blocks || typeof blocks.snapshotStyles !== "function" || typeof blocks.explainStyles !== "function") {
    throw new Error("aimeeBlocksInspect is not loaded; use the bundled aimee-style.js");
  }

  // An element, a selector, or the result of aimeeInspect.pick().
  var resolve = function (target) {
    var element = target;
    if (typeof target === "string") element = document.querySelector(target);
    else if (target && typeof target.selector === "string") element = document.querySelector(target.selector);
    if (!element || element.nodeType !== 1) throw new Error("aimeeStyle: no element for " + String(target));
    return element;
  };

  window.aimeeStyle = {
    snapshot: function (target, options) {
      return blocks.snapshotStyles(resolve(target), options || { depth: 2 });
    },
    explain: function (target) {
      return blocks.explainStyles(resolve(target));
    },
  };
})();
