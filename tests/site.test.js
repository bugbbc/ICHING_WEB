const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createServer } = require("../server");

const root = path.join(__dirname, "..");
const server = createServer({ preview: true });
const pages = ["index", "about", "books", "conferences", "contact", "lectures",
  "research-areas", "research-team", "student-associations"];
let origin;

before(async () => {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  origin = "http://127.0.0.1:" + server.address().port;
});
after(() => server.close());

function get(url, options) {
  return fetch(origin + url, { redirect: "manual", ...options });
}

test("clean URLs serve the nine original pages, including both languages", async () => {
  for (const slug of pages) {
    const route = slug === "index" ? "/" : "/" + slug;
    const response = await get(route + "?lang=zh");
    assert.equal(response.status, 200, route);
    const source = fs.readFileSync(path.join(root, slug + ".html"), "utf8");
    assert.equal(await response.text(), source);
    for (const attr of ["data-title-zh", "data-title-en", "id=\"lang-switch\"", "id=\"menu-toggle\""]) {
      assert.ok(source.includes(attr), slug + ": " + attr);
    }
  }
});

test("old HTML links retain query parameters and use canonical paths", async () => {
  for (const slug of pages) {
    const response = await get("/" + slug + ".html?lang=zh&src=home");
    assert.equal(response.status, slug === "index" ? 301 : 308, slug);
    const route = slug === "index" ? "/" : "/" + slug;
    assert.equal(response.headers.get("location"), route + "?lang=zh&src=home");
  }
  const journal = await get("/journal.html");
  assert.equal(journal.status, 302);
  assert.equal(journal.headers.get("location"), "https://ichingandcivilization.org/");
});

test("all internal links and resources resolve to the intended file type", async () => {
  const links = new Set();
  for (const slug of pages) {
    const html = fs.readFileSync(path.join(root, slug + ".html"), "utf8");
    for (const [, href] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
      const url = new URL(href, origin);
      if (url.origin === origin) links.add(url.pathname + url.search);
    }
  }
  for (const link of links) {
    const response = await get(link, { method: "HEAD", redirect: "follow" });
    assert.equal(response.status, 200, link);
    const ext = path.extname(link.split("?")[0]);
    const mime = { ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".pdf": "application/pdf" };
    assert.equal(response.headers.get("content-type").split(";")[0], mime[ext] || "text/html", link);
  }
});

test("PDF reads support the first and last bytes, HEAD, and unsatisfiable ranges", async () => {
  const file = "publications/kun-hexagram.pdf";
  const bytes = fs.readFileSync(path.join(root, file));
  const head = await get("/" + file, { method: "HEAD" });
  assert.equal(head.headers.get("content-length"), String(bytes.length));
  assert.equal(head.headers.get("accept-ranges"), "bytes");
  assert.equal(await head.text(), "");
  for (const [range, start, end] of [["0-15", 0, 15], ["-20", bytes.length-20, bytes.length-1],
      ["10-", 10, bytes.length-1]]) {
    const response = await get("/" + file, { headers: { Range: "bytes=" + range } });
    assert.equal(response.status, 206);
    assert.equal(response.headers.get("content-range"), "bytes " + start + "-" + end + "/" + bytes.length);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes.subarray(start, end + 1));
  }
  const invalid = await get("/" + file, { headers: { Range: "bytes=" + bytes.length + "-" } });
  assert.equal(invalid.status, 416);
  assert.equal(invalid.headers.get("content-range"), "bytes */" + bytes.length);
});

test("only public content is served, preview cannot submit inquiries", async () => {
  for (const route of ["/missing", "/server.js", "/package.json", "/tests/site.test.js", "/data/inquiries.ndjson"]) {
    assert.equal((await get(route)).status, 404, route);
  }
  const post = await get("/api/inquiry", { method: "POST" });
  assert.equal(post.status, 405);
});

test("legacy links point to the correct section without forwarding queries off site", async () => {
  const routes = [
    ["/main/books.html?lang=zh", 301, "/books.html?lang=zh"],
    ["/contact/?lang=en", 308, "/contact?lang=en"],
    ["/guanju", 302, "https://www.ichingciv.net/"],
    ["/guanju/index.html", 302, "https://www.ichingciv.net/"],
    ["/consult/zh?src=local", 302, "https://ichingciv.com/zh/index.html"],
  ];
  for (const [url, code, destination] of routes) {
    const response = await get(url);
    assert.equal(response.status, code, url);
    assert.equal(response.headers.get("location"), destination, url);
  }
});

test("invalid inquiry bodies never reach storage or delivery", async (t) => {
  const app = createServer();
  await new Promise(resolve => app.listen(0, "127.0.0.1", resolve));
  t.after(() => app.close());
  const storage = t.mock.method(fs.promises, "mkdir", async () => {
    throw new Error("unexpected write");
  });
  const url = "http://127.0.0.1:" + app.address().port + "/api/inquiry";
  for (const body of ["null", "[]", "{", "{}", "x".repeat(1024 * 1024 + 1)]) {
    const response = await fetch(url, { method: "POST", body });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).ok, false);
  }
  assert.equal(storage.mock.callCount(), 0);
});
