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

test("all page menus keep the five bilingual sections without Community or Consult", () => {
  for (const slug of pages) {
    const html = fs.readFileSync(path.join(root, slug + ".html"), "utf8");
    const panel = html.match(/<div class="nav-panel"[\s\S]*?<\/header>/)[0];
    const footer = html.match(/<footer\b[\s\S]*?<\/footer>/)[0];
    const nav = panel + footer;
    assert.doesNotMatch(nav, /社群|Community|咨询|CONSULT|js-consult-link|ichingciv\.(net|com)|student-associations\.html/i, slug);
    assert.equal((panel.match(/data-nav-toggle/g) || []).length, 3, slug);
    const research = [...panel.matchAll(/<a\b[^>]*href="(research-(?:areas|team)\.html)"[^>]*>([\s\S]*?)<\/a\s*>/g)];
    assert.deepEqual(research.map(([, href, text]) => [
      href, text.match(/class="lang-zh">([^<]+)/)?.[1], text.match(/class="lang-en">([^<]+)/)?.[1],
    ]), [
      ["research-areas.html", "领域与项目", "Areas and Projects"],
      ["research-team.html", "团队与网络", "Team and Networks"],
    ], slug);
    const top = panel.replace(/<div class="nav-submenu">[\s\S]*?<\/div>/g, "");
    assert.match(top, /<a\b[^>]*href="contact\.html"[^>]*>\s*<span class="lang-zh">联系<\/span\s*>/, slug);
    const labels = [...top.matchAll(/<span class="lang-(?:zh|en)">([^<]+)<\/span/g)];
    assert.deepEqual(labels.map(match => match[1]), [
      "关于", "About", "研究", "Research", "活动", "Events",
      "出版", "Publications", "联系", "Contact",
    ], slug);
    assert.match(panel, /id="lang-switch"/, slug);
  }
});

test("home, subpages and menu interaction use the same narrow-screen breakpoint", () => {
  const script = fs.readFileSync(path.join(root, "site.js"), "utf8");
  const compact = script.match(/const compact = window\.matchMedia\("([^"]+)"\)/)?.[1];
  assert.equal(compact, "(max-width: 26em)");
  const css = fs.readFileSync(path.join(root, "subpages.css"), "utf8");
  const menu = css.match(/@media\s+([^{]+?)\s*\{\s*\.menu-toggle\s*\{\s*display:\s*inline-flex/);
  assert.equal(menu?.[1], compact);
  const assets = new Set();
  for (const slug of pages) {
    const html = fs.readFileSync(path.join(root, slug + ".html"), "utf8");
    const shared = [...html.matchAll(/(?:href|src)="((?:subpages\.css|site\.js)\?v=[\d-]+)"/g)];
    assert.equal(shared.length, 2, slug);
    assets.add(shared.map(match => match[1]).join(" "));
    assert.doesNotMatch(html, /\.menu-toggle\s*\{/, slug);
    assert.match(html, /id="lang-switch"[^>]*><span class="action-face">中文<\/span>/, slug);
  }
  assert.equal(assets.size, 1);
});

test("About presents the bilingual Institute, work and mission sections without footer shortcuts", () => {
  const html = fs.readFileSync(path.join(root, "about.html"), "utf8");
  const main = html.match(/<main\b[\s\S]*?<\/main>/)[0];
  const headings = [...main.matchAll(/<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/g)];
  for (const [lang, expected] of Object.entries({
    zh: ["关于我们", "易经文明研究院", "我们的工作", "研究", "活动", "出版", "我们的使命"],
    en: ["About Us", "I Ching Civilization Institute", "Our Work", "Research", "Events", "Publications", "Our Mission"],
  })) {
    const label = new RegExp('<span class="lang-' + lang + '">([^<]+)</span>');
    assert.deepEqual(headings.map(([, heading]) => heading.match(label)?.[1]), expected);
  }
  assert.match(main, /<cite>Journal of I Ching and Civilization<\/cite>/);
  const footer = html.match(/<footer\b[\s\S]*?<\/footer>/)[0];
  assert.match(footer, /footer-copy/);
  assert.doesNotMatch(footer, /<nav\b|<a\b/);
});

test("the research pages keep paired translations and working section links", async () => {
  for (const slug of ["areas", "team"]) {
    const response = await get("/research-" + slug);
    const main = (await response.text()).match(/<main\b[\s\S]*?<\/main>/)[0];
    const links = [...main.matchAll(/href="#([^"]+)"/g)].map(match => match[1]);
    assert.deepEqual(links, slug === "areas" ? ["areas", "projects", "emerging"] : ["team", "fellows", "networks"]);
    for (const id of links) assert.equal(main.split('id="' + id + '"').length, 2, id);
    const languages = [...main.matchAll(/class="lang-(zh|en)">[^<]+</g)].map(match => match[1]);
    assert.match(languages.join(""), /^(zhen)+$/, slug);
    const illustration = await get("/images/research-" + (slug === "areas" ? "book" : "network") + ".svg");
    assert.equal(illustration.status, 200);
    assert.match(illustration.headers.get("content-type"), /^image\/svg\+xml/);
  }
});

test("six research areas lead to two directed projects and three emerging projects", () => {
  const page = fs.readFileSync(path.join(root, "research-areas.html"), "utf8");
  assert.doesNotMatch(page, /class="project-no"|>\s*2\.[1-5]\s*</);
  assert.equal((page.match(/class="field-card"/g) || []).length, 6);
  const projects = [...page.matchAll(/<article class="current-project">([\s\S]*?)<\/article>/g)];
  assert.equal(projects.length, 2);
  assert.match(projects[0][1], /法治研究[\s\S]+Rule of Law[\s\S]+张远和博士[\s\S]+Dr\. Zhang Yuanhe/);
  assert.match(projects[1][1], /心理学研究[\s\S]+Psychology[\s\S]+张文智教授[\s\S]+Professor Zhang Wenzhi/);
  assert.deepEqual(projects.map(([, text]) => text.match(/<li>/g).length), [3, 4]);
  assert.equal((page.match(/class="emerging-project"/g) || []).length, 3);
  assert.match(page, /莱布尼茨—白晋[\s\S]+Leibniz–Bouvet/);
});

test("the team page distinguishes the director, fellows, academic contacts and exchange areas", () => {
  const page = fs.readFileSync(path.join(root, "research-team.html"), "utf8");
  const director = page.match(/<article class="director">([\s\S]*?)<\/article>/)[1];
  assert.match(director, /张远和博士[\s\S]+Dr\. Zhang Yuanhe[\s\S]+北京大学公法学博士[\s\S]+PhD in Public Law, Peking University/);
  assert.equal(director.match(/<li>/g).length, 4);
  for (const [group, size] of [["fellows-list", 8], ["network-list", 4]]) {
    const list = page.split('<dl class="' + group + '">')[1].split("</dl>")[0];
    assert.equal(list.match(/<dt>/g).length, size);
    assert.equal(list.match(/<dd>/g).length, size);
  }
  assert.equal(page.split('id="networks"')[1].match(/<li>/g).length, 6);
});

test("contact details distinguish official channels from the Shanghai Base address", async () => {
  const page = await (await get("/contact")).text();
  const [institute, shanghai] = [...page.matchAll(/<section class="contact-panel\b[^"]*"[^>]*>([\s\S]*?)<\/section>/g)]
    .map(match => match[1].replace(/<\/?span\b[^>]*>/g, "").replaceAll("&#160;", " "));
  assert.match(institute, /中国香港九龙旺角弥敦道610号荷李活商业中心11楼/);
  assert.match(institute, /11th Floor, Hollywood Commercial Centre, 610 Nathan Road, Mong Kok, Kowloon, Hong Kong/);
  assert.match(institute, /999077/);
  assert.match(institute, /href="https:\/\/ichingciv\.org"[^>]*>\s*https:\/\/ichingciv\.org\s*</);
  assert.match(shanghai, /易学与世界文明研究中心[\s\S]*Center for I Ching and World Civilizations/);
  assert.match(shanghai, /中国上海市浦东新区沪城环路999号/);
  assert.match(shanghai, /Hucheng Ring Road 999, Pudong, Shanghai, China\./);
  assert.equal(shanghai.match(/<dd>/g).length, 1);
  assert.doesNotMatch(shanghai, /mailto:|Postal Code|邮政编码/);
  const skyline = await get("/images/contact-cities.svg", { method: "HEAD" });
  assert.equal(skyline.status, 200);
  assert.match(skyline.headers.get("content-type"), /^image\/svg\+xml/);
});

test("the institute and both conference translations link to the official mailbox", async () => {
  for (const [path, count] of [["/contact", 1], ["/conferences", 2]]) {
    const html = await (await get(path)).text();
    const links = [...html.matchAll(/<a\b[^>]*href="mailto:([^"]+)"[^>]*>([^<]+)<\/a>/g)];
    assert.equal(links.length, count, path);
    for (const [, recipient, label] of links) {
      assert.equal(recipient, "info@ichingciv.org");
      assert.equal(label, recipient);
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

test("each lecture link targets its own bilingual card with the same date and titles", () => {
  const home = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const lectures = fs.readFileSync(path.join(root, "lectures.html"), "utf8");
  const rows = [...home.matchAll(/<article class="event-row">([\s\S]*?)<\/article>/g)];
  assert.equal(rows.length, 3);
  const targets = new Set();
  for (const [, row] of rows) {
    const date = row.match(/datetime="([\d-]+)T/)[1];
    const href = row.match(/<a class="event-link" href="([^"]+)"/)[1];
    const target = new URL(href, origin);
    assert.equal(target.pathname, "/lectures.html");
    assert.equal(target.hash, "#lecture-" + date);
    targets.add(target.hash);
    const card = lectures.split('id="' + target.hash.slice(1) + '"')[1]?.split("</article>")[0];
    assert.ok(card, "Missing detail for " + href);
    const dates = date.split("-").map(Number);
    assert.ok(card.includes(dates[0] + " 年 " + dates[1] + " 月 " + dates[2] + " 日"));
    const heading = html => html.match(/<h3>([\s\S]*?)<\/h3>/)[1]
      .replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    assert.equal(heading(card), heading(row));
  }
  assert.equal(targets.size, rows.length);
});

test("June 2026 lecture summaries agree with the schedule in both languages", () => {
  const home = fs.readFileSync(path.join(root, "index.html"), "utf8").split('id="events"')[1];
  const lectures = fs.readFileSync(path.join(root, "lectures.html"), "utf8");
  for (const source of [home, lectures]) {
    assert.match(source, /2026\s*年\s*6\s*月/);
    assert.match(source, /June 2026/);
    assert.doesNotMatch(source, /2026\s*年\s*5\s*月|即将举行|Upcoming Events|will host/i);
  }
});

test("preview serves fresh assets while normal mode retains its static caching policy", async t => {
  const normal = createServer();
  await new Promise(resolve => normal.listen(0, "127.0.0.1", resolve));
  t.after(() => normal.close());
  for (const asset of ["/site.js?v=local", "/subpages.css", "/images/image.png", "/images/language.svg"]) {
    const preview = await get(asset, { method: "HEAD" });
    const live = await fetch("http://127.0.0.1:" + normal.address().port + asset, { method: "HEAD" });
    assert.equal(preview.status, 200, asset);
    assert.equal(live.status, 200, asset);
    assert.equal(preview.headers.get("cache-control"), "no-store", asset);
    assert.equal(live.headers.get("cache-control"), "public, max-age=3600", asset);
  }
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

async function inquiryEndpoint(t) {
  const app = createServer();
  await new Promise(resolve => app.listen(0, "127.0.0.1", resolve));
  t.after(() => app.close());
  const previous = process.env.DISABLE_SENDMAIL;
  process.env.DISABLE_SENDMAIL = "1";
  t.after(() => {
    if (previous === undefined) delete process.env.DISABLE_SENDMAIL;
    else process.env.DISABLE_SENDMAIL = previous;
  });
  return "http://127.0.0.1:" + app.address().port + "/api/inquiry";
}

test("invalid inquiry bodies never reach storage or delivery", async (t) => {
  const url = await inquiryEndpoint(t);
  const storage = t.mock.method(fs.promises, "mkdir", async () => {
    throw new Error("unexpected write");
  });
  for (const body of ["null", "[]", "{", "{}", "x".repeat(1024 * 1024 + 1)]) {
    const response = await fetch(url, { method: "POST", body });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).ok, false);
  }
  assert.equal(storage.mock.callCount(), 0);
});

test("inquiries reject non-text fields and broken Unicode before processing", async t => {
  const url = await inquiryEndpoint(t);
  const storage = t.mock.method(fs.promises, "mkdir", async () => {
    throw new Error("unexpected write");
  });
  const sample = { name: "读者", email: "reader@example.invalid", message: "讲座安排" };
  for (const field of [{ message: {} }, { email: [sample.email] }, { name: true },
    { message: "\ud800" }, { subject: ["hello"] }, { name: "A\u0000B" }]) {
    const response = await fetch(url, { method: "POST", body: JSON.stringify({ ...sample, ...field }) });
    assert.equal(response.status, 400, JSON.stringify(field));
  }
  const corrupt = Buffer.from(JSON.stringify(sample));
  corrupt[corrupt.indexOf("读")] = 0xff;
  const result = await fetch(url, { method: "POST", body: corrupt });
  assert.equal(result.status, 400);
  assert.equal(storage.mock.callCount(), 0);
});

test("valid bilingual inquiries preserve text in storage and the fallback draft without sending mail", async t => {
  const url = await inquiryEndpoint(t);
  t.mock.method(fs.promises, "mkdir", async () => {});
  const log = t.mock.method(fs.promises, "appendFile", async () => {});
  const input = { name: "读者", email: "reader@example.invalid", topic: "event",
    message: "讲座 #2 & Q&A\n读书会 📚" };
  const response = await fetch(url, { method: "POST", body: JSON.stringify(input) });
  const data = await response.json();
  assert.equal(response.status, 202);
  assert.equal(data.delivered, false);
  assert.equal(data.reason, "disabled");
  assert.equal(log.mock.callCount(), 1);
  const saved = JSON.parse(log.mock.calls[0].arguments[1]);
  assert.equal(saved.message, input.message);
  assert.equal(saved.topicLabel, "Events and Lectures");
  const draft = new URL(data.mailFallbackUrl);
  assert.equal(draft.protocol, "mailto:");
  assert.equal(data.recipient, process.env.INQUIRY_EMAIL || "info@ichingciv.org");
  assert.equal(draft.pathname, data.recipient);
  assert.ok(draft.searchParams.get("body").endsWith(input.message));
});
