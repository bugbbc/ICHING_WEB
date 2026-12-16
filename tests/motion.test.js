const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const script = fs.readFileSync(path.join(__dirname, "../site.js"), "utf8");

// Exercise the shipped script with a stationary link, its face and a controlled
// animation clock. No browser, network requests or application data required.
function page({ reduce = false, fine = true } = {}) {
  const face = {
    style: { removeProperty(key) { delete this[key]; } },
    parentElement: { getBoundingClientRect: () => ({
      left: 100, top: 100, width: 160, height: 44, bottom: 144,
    }) },
  };
  const window = new EventTarget();
  const document = Object.assign(new EventTarget(), {
    body: { dataset: {} }, documentElement: {}, links: [],
    getElementById: () => null, querySelector: () => null,
    querySelectorAll: selector => selector === "main .action-face" ? [face] : [],
    closest: () => null,
  });
  const pointer = Object.assign(new EventTarget(), { matches: fine && !reduce });
  const reduced = Object.assign(new EventTarget(), { matches: reduce });
  window.location = { search: "?lang=zh" };
  window.matchMedia = query => query.includes("pointer") ? pointer : reduced;
  let frame;
  vm.runInNewContext(script, {
    window, document, URLSearchParams, innerHeight: 800,
    requestAnimationFrame(callback) {
      assert.equal(frame, undefined, "at most one pending update");
      frame = callback;
      return 1;
    },
    cancelAnimationFrame() { frame = undefined; },
  });
  return {
    face, pointer, window, document,
    move(x, pointerType = "mouse") {
      document.dispatchEvent(Object.assign(new Event("pointermove"), {
        clientX: x, clientY: 122, pointerType, buttons: 0,
      }));
    },
    pending() { return Boolean(frame); },
    flush() {
      const callback = frame;
      frame = undefined;
      callback?.();
    },
  };
}

test("proximity is bounded, coalesced and released on scroll or keyboard use", () => {
  const p = page();
  p.move(25);
  p.flush();
  assert.equal(p.face.style.translate, undefined);
  p.move(180);
  p.move(90);
  p.flush();
  const near = parseFloat(p.face.style.translate);
  assert.ok(near < 0 && near > -4);
  p.move(250);
  p.flush();
  assert.equal(parseFloat(p.face.style.translate), 4);
  assert.equal(p.pending(), false);
  p.window.dispatchEvent(new Event("scroll"));
  assert.equal(p.face.style.translate, undefined);
  p.move(205);
  p.document.dispatchEvent(new Event("keydown"));
  assert.equal(p.pending(), false);
});

test("touch, coarse pointers and reduced motion never attract buttons", () => {
  for (const options of [{ reduce: true }, { fine: false }]) {
    const p = page(options);
    p.move(190);
    assert.equal(p.pending(), false);
  }
  const p = page();
  p.move(225, "touch");
  assert.equal(p.pending(), false);
  p.move(225);
  p.flush();
  p.pointer.matches = false;
  p.pointer.dispatchEvent(new Event("change"));
  assert.equal(p.face.style.translate, undefined);
  p.move(190);
  assert.equal(p.pending(), false);
});
