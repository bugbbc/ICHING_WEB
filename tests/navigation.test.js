const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const script = fs.readFileSync(path.join(__dirname, "../site.js"), "utf8");

function languagePage(page, address, savedLanguage) {
  const source = fs.readFileSync(path.join(__dirname, "../" + page + ".html"), "utf8");
  const body = source.match(/<body\b[^>]*>/)[0];
  const dataset = Object.fromEntries([...body.matchAll(/data-([\w-]+)="([^"]*)"/g)]
    .map(([, key, value]) => [key.replace(/-([a-z])/g, (_, c) => c.toUpperCase()), value]));
  const toggle = Object.assign(new EventTarget(), { querySelector: () => null, setAttribute() {} });
  const location = new URL(address, "https://example.org");
  const link = Object.assign(new URL("about.html", location), {
    getAttribute: () => "about.html", hasAttribute: () => false,
  });
  const window = Object.assign(new EventTarget(), {
    location,
    history: { replaceState(_state, _title, url) { location.href = url.href; } },
    matchMedia: () => Object.assign(new EventTarget(), { matches: false }),
  });
  const document = Object.assign(new EventTarget(), {
    body: { dataset }, documentElement: {}, links: [link],
    getElementById: id => id === "lang-switch" ? toggle : null,
    querySelector: () => null, querySelectorAll: () => [],
  });
  const sessionStorage = {
    getItem: () => savedLanguage,
    setItem: (_key, value) => { savedLanguage = value; },
  };
  vm.runInNewContext(script, { document, window, sessionStorage, URL, URLSearchParams });
  return { dataset, location, link, document, toggle };
}

test("direct home visits start in English even after a Chinese session", () => {
  for (const address of ["/", "/index.html", "/ICHING_WEB/?ref=qr", "/?lang=invalid"]) {
    const { dataset, link, document } = languagePage("index", address, "zh");
    assert.equal(dataset.lang, "en", address);
    assert.equal(document.documentElement.lang, "en");
    assert.equal(link.searchParams.get("lang"), "en");
  }
  assert.equal(languagePage("about", "/about", "zh").dataset.lang, "zh");
});

test("explicit Chinese links, switching and refreshing keep the selected language", () => {
  const { dataset, location, link, toggle } = languagePage("index", "/?ref=qr#events", "zh");
  toggle.dispatchEvent(new Event("click"));
  assert.equal(dataset.lang, "zh");
  assert.equal(location.search, "?ref=qr&lang=zh");
  assert.equal(location.hash, "#events");
  assert.equal(languagePage("index", location.href, "en").dataset.lang, "zh");
  assert.equal(languagePage("about", link.href, "en").dataset.lang, "zh");
  toggle.dispatchEvent(new Event("click"));
  assert.equal(dataset.lang, "en");
  assert.equal(location.searchParams.get("lang"), "en");
});

// Model two adjacent sections. Advance the shipped handlers' clock without
// sleeping, so crossing a button and deliberately resting on it are distinct.
function navigation(t, compact = false) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  function element() {
    const classes = new Set();
    return Object.assign(new EventTarget(), {
      classList: {
        add: name => classes.add(name),
        contains: name => classes.has(name),
        toggle: (name, on) => on ? classes.add(name) : classes.delete(name),
      },
      setAttribute(name, value) { this[name] = value; },
      contains(node) { return node === this; },
    });
  }
  const groups = [element(), element()];
  for (const group of groups) {
    group.button = element();
    group.submenu = element();
    group.querySelector = selector => selector === ".nav-submenu" ? group.submenu : group.button;
  }
  const panel = element();
  panel.querySelector = selector => selector === ".nav-group.open"
    ? groups.find(group => group.classList.contains("open")) : null;
  const window = Object.assign(new EventTarget(), {
    location: { search: "?lang=zh" },
    matchMedia: query => Object.assign(new EventTarget(), { matches: compact && query.includes("max-width") }),
  });
  const document = Object.assign(new EventTarget(), {
    body: { dataset: {} }, documentElement: element(), links: [],
    getElementById: id => ({ "nav-panel": panel, "menu-toggle": element() })[id],
    querySelector: () => null,
    querySelectorAll: selector => selector === ".nav-group" ? groups : [],
  });
  vm.runInNewContext(script, { window, document, URLSearchParams, setTimeout, clearTimeout });
  window.dispatchEvent(new Event("pageshow"));
  return {
    enter: (i, pointerType = "mouse") => groups[i].dispatchEvent(Object.assign(new Event("pointerenter"), { pointerType })),
    leave: i => groups[i].dispatchEvent(Object.assign(new Event("pointerleave"), { pointerType: "mouse" })),
    click: i => groups[i].button.dispatchEvent(new Event("click")),
    escape: () => document.dispatchEvent(Object.assign(new Event("keydown"), { key: "Escape" })),
    tick: ms => t.mock.timers.tick(ms),
    check(active) {
      groups.forEach(({ button, submenu }, i) => {
        assert.equal(button["aria-expanded"], String(active === i));
        assert.equal(submenu.inert, active !== i);
      });
    },
  };
}

test("a quick pass or Escape before hover activation leaves no pending dropdown", t => {
  const nav = navigation(t);
  nav.enter(0);
  nav.tick(100);
  nav.check(null);
  nav.leave(0);
  nav.enter(1);
  nav.escape();
  nav.tick(500);
  nav.check(null);
});

test("diagonal travel preserves the current links, deliberate hovering switches sections", t => {
  const nav = navigation(t);
  nav.enter(0);
  nav.tick(200);
  nav.check(0);
  nav.leave(0);
  nav.enter(1);
  nav.tick(180);
  nav.check(0);
  nav.leave(1);
  nav.enter(0);
  nav.tick(500);
  nav.check(0);
  nav.leave(0);
  nav.enter(1);
  nav.tick(300);
  nav.check(1);
  nav.leave(1);
  nav.tick(200);
  nav.check(1);
  nav.tick(200);
  nav.check(null);
});

test("a click wins immediately over queued hover and pins the chosen section", t => {
  const nav = navigation(t);
  nav.enter(0);
  nav.click(1);
  nav.check(1);
  nav.tick(500);
  nav.check(1);
  nav.escape();
  nav.check(null);
});

test("compact navigation opens on tap without a hover delay", t => {
  const nav = navigation(t, true);
  nav.enter(0);
  nav.tick(500);
  nav.check(null);
  nav.enter(1, "touch");
  nav.click(1);
  nav.check(1);
});

test("a photo that starts fully visible gains a centered pan view on resize", () => {
  const window = Object.assign(new EventTarget(), {
    location: { search: "?lang=en" },
    matchMedia: () => Object.assign(new EventTarget(), { matches: false }),
  });
  const hint = { hidden: false };
  const image = { complete: true };
  const stage = {
    scrollWidth: 800, clientWidth: 800, scrollLeft: 0,
    querySelector: () => null,
    append(node) { assert.equal(node, image); },
  };
  const dialog = Object.assign(new EventTarget(), {
    getAttribute: () => "photo-title",
    querySelector: selector => selector === ".photo-pan" ? stage : hint,
    showModal() { this.open = true; },
  });
  const link = Object.assign(new EventTarget(), {
    setAttribute() {},
    querySelector: selector => selector === "img" ? { cloneNode: () => image } : { innerText: "Lecture" },
  });
  const document = Object.assign(new EventTarget(), {
    body: { dataset: {} }, documentElement: {}, links: [],
    getElementById: id => id === "photo-title" ? {} : null,
    querySelector: selector => selector === "dialog.cover-viewer" ? dialog : null,
    querySelectorAll: selector => selector.includes(".session-photo > a") ? [link] : [],
  });
  vm.runInNewContext(script, { window, document, URLSearchParams });
  link.dispatchEvent(new Event("click"));
  assert.equal(hint.hidden, true);
  assert.equal(stage.tabIndex, -1);
  stage.clientWidth = 320;
  window.dispatchEvent(new Event("resize"));
  assert.equal(hint.hidden, false);
  assert.equal(stage.tabIndex, 0);
  assert.equal(stage.scrollLeft, 240);
  stage.scrollLeft = 110;
  window.dispatchEvent(new Event("resize"));
  assert.equal(stage.scrollLeft, 110);
  stage.clientWidth = 800;
  window.dispatchEvent(new Event("resize"));
  assert.equal(hint.hidden, true);
  assert.equal(stage.tabIndex, -1);
});
