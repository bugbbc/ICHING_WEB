const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createServer } = require("../server");

const root = path.join(__dirname, "..");
const server = createServer({ preview: true });
const pages = ["index", "about", "books", "conferences", "contact", "journal", "lectures",
  "research-areas", "research-team", "student-associations", "seminars", "divination"];
let origin;

before(async () => {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  origin = "http://127.0.0.1:" + server.address().port;
});
after(() => server.close());

function get(url, options) {
  return fetch(origin + url, { redirect: "manual", ...options });
}

test("clean URLs serve all bilingual pages", async () => {
  for (const slug of pages) {
    const route = slug === "index" ? "/" : "/" + slug;
    const response = await get(route + "?lang=zh");
    assert.equal(response.status, 200, route);
    const source = fs.readFileSync(path.join(root, slug + ".html"), "utf8");
    assert.equal(await response.text(), source);
    assert.match(source, /<html lang="en">[\s\S]*<body\b[^>]*data-lang="en"/, slug);
    assert.equal(source.match(/<title>(.*?)<\/title>/)[1], source.match(/data-title-en="([^"]+)"/)[1], slug);
    for (const attr of ["data-title-zh", "data-title-en", "id=\"lang-switch\"", "id=\"menu-toggle\""]) {
      assert.ok(source.includes(attr), slug + ": " + attr);
    }
  }
});

test("every page has a bilingual keyboard shortcut to the main content and a coherent outline", () => {
  for (const slug of pages) {
    const html = fs.readFileSync(path.join(root, slug + ".html"), "utf8");
    const first = html.match(/<body\b[^>]*>\s*<a class="skip-link" href="#([^"]+)">([\s\S]*?)<\/a>/);
    assert.ok(first, slug);
    assert.match(first[2], /跳至正文[\s\S]*Skip to main content/, slug);
    const main = html.match(/<main\b[^>]*>/)[0];
    assert.ok(main.includes('id="' + first[1] + '"') && main.includes('tabindex="-1"'), slug);
    assert.equal((html.match(/<h1\b/g) || []).length, 1, slug);
    let previous = 0;
    for (const [, level] of html.matchAll(/<h([1-6])\b/g)) {
      assert.ok(Number(level) <= previous + 1, slug + ": h" + previous + " to h" + level);
      previous = Number(level);
    }
  }
});

test("all pages keep the five bilingual header sections and omit footer shortcuts", () => {
  for (const slug of pages) {
    const html = fs.readFileSync(path.join(root, slug + ".html"), "utf8");
    const panel = html.match(/<div class="nav-panel"[\s\S]*?<\/header>/)[0];
    const footer = html.match(/<footer\b[\s\S]*?<\/footer>/)[0];
    assert.match(footer, /footer-copy/, slug);
    assert.doesNotMatch(footer, /<nav\b|<a\b/, slug);
    assert.doesNotMatch(panel + footer, /社群|Community|咨询|CONSULT|js-consult-link|ichingciv\.(net|com)|student-associations\.html/i, slug);
    assert.equal((panel.match(/data-nav-toggle/g) || []).length, 3, slug);
    assert.doesNotMatch(panel, /nav-caret/, slug);
    assert.equal((panel.match(/href="journal\.html"/g) || []).length, 1, slug);
    assert.doesNotMatch(panel, /ichingandcivilization\.org/i, slug);
    const research = [...panel.matchAll(/<a\b[^>]*href="(research-(?:areas|team)\.html)"[^>]*>([\s\S]*?)<\/a\s*>/g)];
    assert.deepEqual(research.map(([, href, text]) => [
      href, text.match(/class="lang-zh">([^<]+)/)?.[1], text.match(/class="lang-en">([^<]+)/)?.[1],
    ]), [
      ["research-areas.html", "领域与项目", "Areas and Projects"],
      ["research-team.html", "团队与网络", "Team and Networks"],
    ], slug);
    const events = [...panel.matchAll(/<a\b([^>]*)href="(lectures|conferences|seminars|divination)\.html">([\s\S]*?)<\/a>/g)];
    assert.deepEqual(events.map(([, attrs, name, labels]) => {
      assert.equal(attrs.includes("is-current"), name === slug, slug);
      return [name, ...Array.from(labels.matchAll(/class="lang-(?:zh|en)">([^<]+)/g), m => m[1])];
    }), [
      ["lectures", "讲座", "Lectures"], ["conferences", "会议", "Conferences"],
      ["seminars", "研讨会", "Seminars"], ["divination", "占筮体验", "Divination Experiences"],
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

test("the desktop page width, typography and section dividers stop growing together", () => {
  const css = fs.readFileSync(path.join(root, "subpages.css"), "utf8");
  const home = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(css, /--content-max:\s*1280px;/);
  assert.match(css, /--content-width:\s*min\(var\(--content-max\), 100% - 2rem\)/);
  assert.match(css, /--page-vw:\s*min\(1vw, var\(--content-max\) \/ 100\)/);
  for (const selector of [".container", ".section-break::before"]) {
    const block = css.split("\n" + selector + " {")[1].split("}")[0];
    assert.match(block, /width: var\(--content-width\)/, selector);
  }
  // A raw viewport size in a fluid heading or gap can change desktop line breaks.
  assert.doesNotMatch(css + home, /clamp\([^;]*\dvw\b/);
  assert.match(home, /@media \(max-width: 60em\)\s*{\s*\.home-hero-grid\s*{\s*grid-template-columns: minmax\(0, 1fr\)/);
});

test("all pages use device width and leave browser zoom available", () => {
  for (const slug of pages) {
    const html = fs.readFileSync(path.join(root, slug + ".html"), "utf8");
    const viewport = html.match(/<meta\s+name="viewport"[^>]*>/g) || [];
    assert.equal(viewport.length, 1, slug);
    assert.match(viewport[0], /width=device-width/, slug);
    assert.doesNotMatch(viewport[0], /maximum-scale|minimum-scale|user-scalable\s*=\s*(?:no|0)/i, slug);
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

test("About presents the bilingual Institute, work and mission sections", () => {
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

test("the contact page links to the official mailbox", async () => {
  const html = await (await get("/contact")).text();
  const links = [...html.matchAll(/<a\b[^>]*href="mailto:([^"]+)"[^>]*>([^<]+)<\/a>/g)];
  assert.equal(links.length, 1);
  assert.equal(links[0][1], "info@ichingciv.org");
  assert.equal(links[0][2], links[0][1]);
});

test("old HTML links retain query parameters and use canonical paths", async () => {
  for (const slug of pages) {
    const response = await get("/" + slug + ".html?lang=zh&src=home");
    assert.equal(response.status, slug === "index" ? 301 : 308, slug);
    const route = slug === "index" ? "/" : "/" + slug;
    assert.equal(response.headers.get("location"), route + "?lang=zh&src=home");
  }
});

test("Journal stays on the main site until the reader follows the official link", async () => {
  for (const lang of ["zh", "en"]) {
    const response = await get("/journal?lang=" + lang);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("refresh"), null);
    assert.equal(response.headers.get("location"), null);
    const html = await response.text();
    assert.doesNotMatch(html, /http-equiv=["']refresh|location\s*[.=]|<iframe\b/i);
    assert.match(html, /《易经与文明》/);
    assert.match(html, /Journal of I Ching and Civilization/);
    assert.match(html, /访问期刊官方网站：/);
    assert.match(html, /Visit the Journal Website:/);
    const links = [...html.matchAll(/<a\b[^>]*href="(https?:[^"]+)"[^>]*>/g)];
    assert.deepEqual(links.map(match => match[1]), ["https://ichingandcivilization.org"]);
    assert.match(links[0][0], /target="_blank"/);
    assert.match(links[0][0], /rel="[^"]*noopener/);
  }
  assert.doesNotMatch(fs.readFileSync(path.join(root, "_redirects"), "utf8"), /ichingandcivilization\.org/i);
});

test("section banners pair the heading with decorative art and keep summaries below the banner", () => {
  for (const slug of pages.filter(name => name !== "index")) {
    const html = fs.readFileSync(path.join(root, slug + ".html"), "utf8");
    const hero = html.match(/<(?:section|header) class="page-hero\b[\s\S]*?<\/(?:section|header)>/)?.[0];
    assert.ok(hero, slug);
    assert.match(hero, /class="hero-summary"[\s\S]*class="page-title"/, slug);
    assert.match(hero, /<(?:img|svg) class="hero-art\b[^>]+(?:alt=""|aria-hidden="true")/, slug);
    assert.doesNotMatch(hero, /class="hero-meta"/, slug);
    if (slug === "student-associations") {
      assert.equal(html.match(/class="hero-meta-card"/g)?.length, 3, slug);
    }
  }
});

test("Books features only The Heavenly Principles of the Zhouyi and its excerpt in both languages", () => {
  const html = fs.readFileSync(path.join(root, "books.html"), "utf8");
  assert.equal(html.match(/<article\b/g)?.length, 1);
  assert.doesNotMatch(html, /文化场所管理|Cultural Venue|其他专著|Other Monographs|book-series|book-excerpts|hero-meta-card|书系规划|出版计划|publishing plans/i);
  const feature = html.match(/<article[^>]+id="zhouyi-tianyi"[\s\S]*?<\/article>/)?.[0];
  assert.ok(feature);
  assert.match(feature, /<time datetime="2027">/);
  for (const [lang, fields] of Object.entries({
    zh: ["即将出版", "《周易天义》", "张远和", "上海人民出版社", "2027年"],
    en: ["Forthcoming", "The Heavenly Principles of the Zhouyi", "Zhang Yuanhe", "Shanghai People's Publishing House", "2027"],
  })) {
    for (const field of fields) assert.ok(feature.includes(`class="lang-${lang}">${field}`), field);
    const topics = feature.match(new RegExp(`<ol class="lang-${lang}"[^>]*>([\\s\\S]*?)</ol>`));
    assert.equal(topics?.[1].match(/<li>/g)?.length, 7);
    const prose = [...feature.matchAll(new RegExp(`<div class="lang-${lang}"[^>]*>([\\s\\S]*?)</div>`, "g"))];
    assert.deepEqual(prose.map(block => block[1].match(/<p>/g).length), [5, 2]);
  }
  assert.match(feature, /href="publications\/zhouyi-tianyi-excerpt\.pdf"/);
  assert.match(feature, /<small lang="zh-Hans">周易天义<\/small>/);
  assert.doesNotMatch(html, /zh-Hant|天義|張遠和/);
  const covers = [...feature.matchAll(/<a class="lang-(zh|en)" href="(images\/[^"]+\.webp(?:\?v=\d+)?)"[^>]*>[\s\S]*?<\/a>/g)];
  assert.equal(covers.length, 4);
  for (const lang of ["zh", "en"]) {
    const pair = covers.filter(([, locale]) => locale === lang);
    assert.equal(pair.length, 2);
    for (const [i, side] of ["front", "back"].entries()) {
      const [markup, , url] = pair[i];
      const caption = (lang === "zh" ? ["封面", "封底"] : ["Front cover", "Back cover"])[i];
      assert.equal(url.split("?")[0], `images/zhouyi-tianyi-${side}-${lang}.webp`);
      assert.ok(markup.includes(`src="${url}"`));
      assert.ok(markup.includes(`aria-labelledby="book-title ${side}-caption-${lang}"`));
      assert.ok(markup.includes(`id="${side}-caption-${lang}">${caption}</span>`));
      assert.ok(markup.includes(lang === "zh" ? `alt="《周易天义》${caption}` : `alt="${caption} of The Heavenly Principles of the Zhouyi`));
      assert.doesNotMatch(markup, /Journal of I Ching|ichingandcivilization\.org|Vol\. 1|孤舟|lone boat/);
    }
  }
  assert.deepEqual([...html.matchAll(/href="publications\/([^"]+\.pdf)"/g)].map(m => m[1]),
    ["zhouyi-tianyi-excerpt.pdf"]);
});

test("home omits the publications grid and the four retired article PDFs are unavailable", async () => {
  const home = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.doesNotMatch(home, /id="publications"|program-card|最新出版|New Publications|阅读论文/);
  for (const file of ["kun-hexagram.pdf", "kan-and-li-hexagrams.pdf", "sun-and-yi-new.pdf", "tai-and-pi-new.pdf"]) {
    assert.equal(fs.existsSync(path.join(root, "publications", file)), false, file);
    const response = await get("/publications/" + file);
    assert.equal(response.status, 404, file);
  }
  for (const file of ["zhouyi-tianyi-excerpt.pdf", "cultural-venue-law-excerpt.pdf"]) {
    const response = await get("/publications/" + file, { method: "HEAD" });
    assert.equal(response.status, 200, file);
    assert.equal(response.headers.get("content-type"), "application/pdf", file);
  }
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
    const mime = { ".js": "text/javascript", ".css": "text/css", ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml", ".pdf": "application/pdf" };
    assert.equal(response.headers.get("content-type").split(";")[0], mime[ext] || "text/html", link);
  }
});

test("in-page links and accessibility references all point to unique elements", () => {
  const sources = new Map(pages.map(slug => [
    slug, fs.readFileSync(path.join(root, slug + ".html"), "utf8"),
  ]));
  for (const [slug, html] of sources) {
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
    assert.equal(ids.length, new Set(ids).size, "duplicate id in " + slug);
    for (const [, names] of html.matchAll(/\saria-(?:controls|labelledby|describedby)="([^"]+)"/g)) {
      for (const name of names.split(/\s+/)) assert.ok(ids.includes(name), slug + ": " + name);
    }
    for (const [, href] of html.matchAll(/\shref="([^"]*#[^"]+)"/g)) {
      const url = new URL(href, origin + "/" + slug + ".html");
      if (url.origin !== origin) continue;
      const page = url.pathname.slice(1).replace(/\.html$/, "") || "index";
      const id = decodeURIComponent(url.hash.slice(1));
      assert.ok(sources.get(page)?.includes('id="' + id + '"'), slug + ": " + href);
    }
  }
});

test("PDF reads support the first and last bytes, HEAD, and unsatisfiable ranges", async () => {
  const file = "publications/zhouyi-tianyi-excerpt.pdf";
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

test("each bilingual event highlight links to the featured chapter, and every local jump resolves once", () => {
  const home = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const notices = [...home.matchAll(/<a class="event-notice" href="(\w+)\.html#([^"]+)">([\s\S]*?)<\/a>/g)];
  assert.deepEqual(notices.map(([, slug, id]) => [slug, id]), [
    ["lectures", "lecture-2027-04-15"],
    ["seminars", "summer-2027"],
    ["divination", "student-sessions-2027"],
    ["conferences", "annual-forum-2026"],
  ]);
  for (const [, slug, id, notice] of notices) {
    const html = fs.readFileSync(path.join(root, slug + ".html"), "utf8");
    const chapter = html.split('id="' + id + '"')[1]?.split("</section>")[0];
    assert.ok(chapter, slug);
    const heading = notice.match(/<strong>(.*?)<\/strong>/)[1].replace(/<span>([^<]*)<\/span>/g, "$1");
    const titles = [...heading.matchAll(/class="lang-(zh|en)">([^<]+)/g)];
    assert.deepEqual(titles.map(m => m[1]), ["zh", "en"]);
    for (const [, , title] of titles) assert.ok(chapter.includes(title), title);
    for (const [, hash] of html.matchAll(/href="#([^"]+)"/g)) {
      assert.equal(html.split('id="' + hash + '"').length, 2, slug + "#" + hash);
    }
    assert.ok(html.includes('href="#' + id + '"'), slug);
  }
});

test("bilingual event headings and disclosure titles omit outline numbering", () => {
  for (const slug of ["lectures", "conferences", "seminars", "divination"]) {
    const html = fs.readFileSync(path.join(root, slug + ".html"), "utf8");
    const headings = [...html.matchAll(/<(h[1-5]|summary)\b[^>]*>([\s\S]*?)<\/\1>/g)];
    assert.ok(headings.length, slug);
    for (const [, , heading] of headings) {
      const labels = [...heading.matchAll(/class="lang-(zh|en)"\s*>\s*([^<]+)/g)];
      for (const [, lang, label] of labels) {
        assert.doesNotMatch(label, /^(?:[一二三四五六七八九十]+、|（[一二三四五六七八九十]+）|\(\d+\)\s|\d+\.\d*\s|第[一二三]场：|Session I+:)/, slug + " " + lang + " " + label);
      }
    }
  }
});

test("the forum overview contains the only group photo and its bilingual zoom link", () => {
  const html = fs.readFileSync(path.join(root, "conferences.html"), "utf8");
  const overview = html.split('id="forum-overview"')[1].split("</section>")[0];
  assert.doesNotMatch(html, /(?:id="forum-photo"|href="#forum-photo"|论坛照片|Photo Gallery)/);
  assert.equal((html.match(/src="images\/annual-forum-2026\.jpg"/g) || []).length, 1);
  assert.match(overview, /<a href="images\/annual-forum-2026\.jpg"[^>]*>[\s\S]*?<img src="images\/annual-forum-2026\.jpg"[\s\S]*?查看大图[\s\S]*?Enlarge photo[\s\S]*?<\/a>/);
  const caption = overview.match(/<figcaption[^>]*>([\s\S]*?)<\/figcaption>/)[1];
  assert.match(overview, /aria-describedby="forum-photo-caption"/);
  assert.match(caption, /<strong id="forum-photo-caption">.*特邀学者与参会人员合影.*Group Photograph.*<\/strong>/);
  const text = caption.replace(/<[^>]+>/g, "");
  assert.ok(text.includes("2026年10月28日，《易经与文明》年度论坛于上海海洋大学举行。"));
  assert.ok(text.includes("《易经与文明》——跨学科、跨文明的学术交流。"));
  assert.ok(text.includes("The 2026 Annual Forum of the I Ching and Civilization, held at Shanghai Ocean University on October 28, 2026."));
  assert.ok(text.includes("I Ching and Civilization — Academic Exchange Across Disciplines and Civilizations."));
});

test("the forum report retains both sessions without the archived concept note or call for papers", () => {
  const html = fs.readFileSync(path.join(root, "conferences.html"), "utf8");
  const talks = [...html.matchAll(/<ol class="forum-talks" start="(\d+)">([\s\S]*?)<\/ol>/g)];
  assert.deepEqual(talks.map(([, start, content]) => [
    Number(start), (content.match(/<li>/g) || []).length,
    (content.match(/class="lang-zh"/g) || []).length, (content.match(/class="lang-en"/g) || []).length,
  ]), [[1, 7, 7, 7], [8, 2, 2, 2]]);
  const jumps = html.match(/<div class="research-links event-jumps">([\s\S]*?)<\/div>/)[1];
  assert.deepEqual([...jumps.matchAll(/href="#([^"]+)"/g)].map(m => m[1]), ["annual-forum-2026", "presentations"]);
  assert.match(html, /id="presentations"[\s\S]*id="forum-significance"/);
  assert.doesNotMatch(html, /forum-archive|call-for-papers|forum-document|会议存档|征稿启事|Conference archive|Concept Note|Call for Papers|CFP 2026/i);
});

test("the 2027 programs keep their date status and expandable 2026 records in both languages", () => {
  for (const [slug, count, zh, en] of [
    ["lectures", 2, "2027年4月15日", "April 15, 2027"],
    ["seminars", 1, "2027年暑期（具体安排另行公布）", "Summer 2027 (Further details to be announced)"],
    ["divination", 1, "2027年（具体时间另行公布）", "2027 (To be announced)"],
  ]) {
    const html = fs.readFileSync(path.join(root, slug + ".html"), "utf8");
    const past = [...html.matchAll(/<details class="event-past">([\s\S]*?)<\/details>/g)];
    assert.equal(past.length, count, slug);
    for (const [, entry] of past) {
      assert.match(entry, /<summary>.*lang-zh.*lang-en.*2026.*<\/summary>/);
      assert.match(entry, /class="event-story"[\s\S]*lang-zh[\s\S]*lang-en/);
    }
    const facts = html.split('class="event-feature-head"')[1].split("</dl>")[0];
    assert.ok(facts.includes(zh) && facts.includes(en), slug);
  }
});

test("each past event pairs its summary and bilingual inline preview with the correct photo", () => {
  for (const [page, id, speaker, file] of [
    ["lectures", "lecture-2026-06-04", "张文智教授", "zhang-wenzhi-lecture.jpg"],
    ["lectures", "lecture-2026-06-09", "卓新平教授", "zhuo-xinping-lecture.jpg"],
    ["seminars", "summer-2026", "张远和博士", "zhouyi-seminar-class.jpg"],
    ["divination", "student-sessions-2026", "张远和博士", "zhouyi-divination-session-2026.jpg"],
  ]) {
    const html = fs.readFileSync(path.join(root, page + ".html"), "utf8");
    const records = [...html.matchAll(/<details class="event-past">([\s\S]*?)<\/details>/g)];
    const entry = records.find(([, text]) => text.includes('id="' + id + '"'))?.[1];
    assert.ok(entry?.includes(speaker), id);
    const [summary, detail] = entry.split("</summary>");
    const src = 'src="images/' + file + '"';
    assert.ok(summary.includes(src), id);
    const photos = [...detail.matchAll(/<figure class="session-photo">([\s\S]*?)<\/figure>/g)];
    assert.equal(photos.length, 1, id);
    const photo = photos[0][1];
    assert.ok(photo.includes('href="images/' + file + '"') && photo.includes(src), id);
    assert.match(photo, /查看大图[\s\S]+Enlarge photo/);
    const caption = photo.match(/aria-describedby="([^"]+)"/)?.[1];
    const note = photo.match(/<figcaption\b[\s\S]*?<\/figcaption>/)?.[0];
    assert.equal(caption, id + "-caption", id);
    assert.ok(note?.includes('id="' + caption + '"'), id);
    assert.match(note, /lang-zh[\s\S]+lang-en/);
    if (page === "divination") {
      assert.match(note, /<strong id="student-sessions-2026-caption">/);
      const text = note.replace(/<[^>]+>/g, "");
      assert.ok(text.includes("一对一《周易》占筮与交流反思活动"));
      assert.ok(text.includes("2026年活动期间，张远和与一名大学生在上海海洋大学进行面对面交流。"));
      assert.ok(text.includes("借助《周易》智慧，探索个人问题与人生困惑。"));
      assert.ok(text.includes("Individual I Ching Divination and Reflective Dialogue Session"));
      assert.ok(text.includes("A face-to-face session between Zhang Yuanhe and a university student during the 2026 activities at Shanghai Ocean University."));
      assert.ok(text.includes("Exploring personal questions through the wisdom of the I Ching."));
    }
    assert.match(html, /<dialog class="cover-viewer"[\s\S]*class="photo-pan"/);
  }
});

test("event jump links put past activities before upcoming plans", () => {
  for (const [page, targets] of [
    ["lectures", ["past-lectures", "lecture-2027-04-15"]],
    ["seminars", ["past-seminars", "summer-2027", "teaching"]],
    ["divination", ["past-sessions", "student-sessions-2027", "reflection"]],
  ]) {
    const html = fs.readFileSync(path.join(root, page + ".html"), "utf8");
    const jumps = html.split('class="research-links event-jumps"')[1].split("</div>")[0];
    assert.deepEqual([...jumps.matchAll(/href="#([^"]+)"/g)].map(match => match[1]), targets, page);
  }
});

test("the lectures page excludes the retired June lecture series", () => {
  const html = fs.readFileSync(path.join(root, "lectures.html"), "utf8");
  assert.doesNotMatch(html, /六月系列|三场学术讲座系列|June 2026 series|june-2026/);
});

test("home keeps bilingual event highlights without the retired June lecture series", () => {
  const events = fs.readFileSync(path.join(root, "index.html"), "utf8").split('id="events"')[1].split("</section>")[0];
  assert.match(events, /活动近讯[\s\S]*Event highlights/);
  assert.equal((events.match(/class="event-notice"/g) || []).length, 4);
  assert.doesNotMatch(events, /系列讲座|Lecture Series|event-ledger|lecture-2026-06-/);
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
    ["/main/journal.html?lang=zh", 301, "/journal?lang=zh"],
    ["/journal/?lang=en", 308, "/journal?lang=en"],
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
    subject: "《周易》读书会", timeline: "四月前", page: "/contact", lang: "zh",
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
  const body = draft.searchParams.get("body");
  assert.ok(body.endsWith(input.message));
  for (const field of ["subject", "timeline", "page", "lang"]) {
    assert.ok(body.includes(input[field]), "Missing draft field: " + field);
  }
});
