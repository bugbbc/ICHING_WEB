const http = require("http");
const fs = require("fs");
const fsp = require("fs/promises");
const path = require("path");
const { spawn } = require("child_process");

const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, "data");
const INQUIRY_LOG = path.join(DATA_DIR, "inquiries.ndjson");
const HOST = process.env.HOST || "127.0.0.1";
const PORT = Number(process.env.PORT || 3000);
const RECIPIENT_EMAIL = process.env.INQUIRY_EMAIL || "ichingciv@gmail.com";
const SENDMAIL_PATH = process.env.SENDMAIL_PATH || "sendmail";
const MAX_BODY_SIZE = 1024 * 1024;

const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".webp": "image/webp",
};

const PAGES = new Set([
  "/about", "/books", "/conferences", "/contact", "/lectures",
  "/research-areas", "/research-team", "/student-associations",
]);

// Read the same exact-path rules as the static hosting configuration.
const redirects = new Map();
for (const line of fs.readFileSync(path.join(ROOT, "_redirects"), "utf8").split(/\r?\n/)) {
  if (!line.trim() || line.trim().startsWith("#")) continue;
  const [from, to, status] = line.trim().split(/\s+/);
  redirects.set(from, { to, status: Number(status) });
}

class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = "ValidationError";
  }
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(body),
    "Content-Type": "application/json; charset=utf-8",
  });
  res.end(body);
}

function sendText(res, statusCode, text) {
  res.writeHead(statusCode, {
    "Content-Type": "text/plain; charset=utf-8",
  });
  res.end(text);
}

function redirect(res, statusCode, location) {
  res.writeHead(statusCode, {
    Location: location,
    "Cache-Control": "no-store",
  });
  res.end();
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => {
    switch (char) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      case "'":
        return "&#39;";
      default:
        return char;
    }
  });
}

function sanitizeHeader(value) {
  return String(value || "")
    .replace(/[\r\n]+/g, " ")
    .trim();
}

function pickTopicLabel(topic) {
  const labels = {
    consulting: "Consulting",
    education: "Education",
    event: "Events and Lectures",
    fellowship: "Fellowship",
    health: "Health",
    law: "Law / Mediation Culture",
    publication: "Publications",
    research: "Academic Collaboration",
    relationship: "Relationship",
  };
  return Object.hasOwn(labels, topic) ? labels[topic] : "Website Inquiry";
}

function normalizeRecord(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new ValidationError("request body must be an object");
  }
  // Do not coerce arrays or objects into plausible-looking message text.
  // Validate Unicode before saving, since the mail fallback encodes these fields.
  function readField(key, fallback = "") {
    const value = input[key] ?? "";
    if (typeof value !== "string" || !value.isWellFormed() || value.includes("\0")) {
      throw new ValidationError(key + " must be valid text");
    }
    return value.trim() || fallback;
  }

  const record = {
    email: readField("email"),
    lang: readField("lang", "zh").toLowerCase(),
    message: readField("message"),
    name: readField("name"),
    organization: readField("organization"),
    page: readField("page"),
    phone: readField("phone"),
    subject: readField("subject"),
    timeline: readField("timeline"),
    topic: readField("topic", "consulting"),
  };

  if (!record.name) {
    throw new ValidationError("name is required");
  }

  if (!record.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(record.email)) {
    throw new ValidationError("a valid email is required");
  }

  if (!record.message) {
    throw new ValidationError("message is required");
  }

  if (record.message.length > 8000) {
    throw new ValidationError("message is too long");
  }

  return {
    ...record,
    submittedAt: new Date().toISOString(),
    topicLabel: pickTopicLabel(record.topic),
  };
}

async function persistInquiry(record) {
  await fsp.mkdir(DATA_DIR, { recursive: true });
  await fsp.appendFile(INQUIRY_LOG, `${JSON.stringify(record)}\n`, "utf8");
}

function buildMailMessage(record) {
  const subjectParts = [
    "[Website Inquiry]",
    record.topicLabel,
    sanitizeHeader(record.name),
  ].filter(Boolean);
  const subject = subjectParts.join(" ");
  const lines = [
    `To: ${RECIPIENT_EMAIL}`,
    "From: Website Form <site-form@localhost>",
    `Reply-To: ${sanitizeHeader(record.email)}`,
    `Subject: ${sanitizeHeader(subject)}`,
    "Content-Type: text/plain; charset=UTF-8",
    "",
    "New inquiry from the website",
    "",
    `Name: ${record.name}`,
    `Email: ${record.email}`,
    `Organization: ${record.organization || "-"}`,
    `Phone: ${record.phone || "-"}`,
    `Topic: ${record.topicLabel}`,
    `Page: ${record.page || "-"}`,
    `Language: ${record.lang || "-"}`,
    `Timeline: ${record.timeline || "-"}`,
    `Subject line: ${record.subject || "-"}`,
    `Submitted at: ${record.submittedAt}`,
    "",
    "Message:",
    record.message,
    "",
  ];
  return lines.join("\n");
}

function deliverMail(record) {
  if (process.env.DISABLE_SENDMAIL === "1") {
    return Promise.resolve({ delivered: false, reason: "disabled" });
  }

  return new Promise((resolve) => {
    const child = spawn(SENDMAIL_PATH, ["-t", "-oi"]);
    const failed = () => resolve({ delivered: false, reason: "mail unavailable" });
    child.on("error", failed);
    child.stdin.on("error", failed);
    child.stdout.resume();
    child.stderr.resume();
    child.on("close", (code) => {
      if (code === 0) resolve({ delivered: true });
      else failed();
    });

    child.stdin.end(buildMailMessage(record));
  });
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let bytes = 0;

    req.on("data", (chunk) => {
      if (bytes > MAX_BODY_SIZE) return;
      bytes += chunk.length;
      if (bytes > MAX_BODY_SIZE) {
        reject(new ValidationError("request body is too large"));
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      if (bytes > MAX_BODY_SIZE) return;
      try {
        // A UTF-8 character can span multiple incoming chunks.
        const decoder = new TextDecoder("utf-8", { fatal: true });
        resolve(JSON.parse(decoder.decode(Buffer.concat(chunks))));
      } catch (error) {
        reject(new ValidationError("request body must be valid JSON"));
      }
    });

    req.on("error", reject);
  });
}

function publicFile(pathname) {
  if (pathname === "/") return path.join(ROOT, "index.html");
  if (PAGES.has(pathname)) return path.join(ROOT, pathname.slice(1) + ".html");
  if (["/site.js", "/subpages.css", "/d3.min.js"].includes(pathname) ||
      /^\/images\/[\w-]+\.(?:png|jpe?g|webp|svg|ico)$/.test(pathname) ||
      /^\/publications\/[\w-]+\.pdf$/.test(pathname)) {
    return path.join(ROOT, pathname.slice(1));
  }
  return null;
}

// Return a single range for PDF readers. Other range formats get the full file.
function pdfRange(value, size) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(value || "");
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  return { start, end };
}

async function serveStatic(req, res, filePath) {
  try {
    const stats = await fsp.stat(filePath);

    if (!stats.isFile()) {
      sendText(res, 404, "Not Found");
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || "application/octet-stream";
    const headers = {
      "Cache-Control": res.getHeader("Cache-Control") ??
        (ext === ".html" ? "no-cache" : "public, max-age=3600"),
      "Content-Type": contentType,
      "Content-Length": stats.size,
    };
    let range = null;
    if (ext === ".pdf") {
      headers["Accept-Ranges"] = "bytes";
      if (req.method === "GET" && !req.headers["if-range"]) {
        range = pdfRange(req.headers.range, stats.size);
      }
      if (range) {
        const { start, end } = range;
        if (start > end) {
          res.writeHead(416, { "Content-Range": "bytes */" + stats.size });
          return res.end();
        }
        headers["Content-Range"] = "bytes " + start + "-" + end + "/" + stats.size;
        headers["Content-Length"] = end - start + 1;
      }
    }
    res.writeHead(range ? 206 : 200, headers);
    if (req.method === "HEAD") return res.end();
    const stream = fs.createReadStream(filePath, range || undefined);
    stream.on("error", () => res.destroy());
    res.on("close", () => stream.destroy());
    stream.pipe(res);
  } catch (error) {
    sendText(res, 404, "Not Found");
  }
}

function buildMailFallbackUrl(record) {
  const subject = encodeURIComponent(
    `[Website Inquiry] ${record.topicLabel} ${record.name}`,
  );
  const body = encodeURIComponent(
    [
      `Name: ${record.name}`,
      `Email: ${record.email}`,
      `Organization: ${record.organization || "-"}`,
      `Phone: ${record.phone || "-"}`,
      `Topic: ${record.topicLabel}`,
      "",
      record.message,
    ].join("\n"),
  );
  return `mailto:${RECIPIENT_EMAIL}?subject=${subject}&body=${body}`;
}

function requestHandler(req, res) {
  let requestUrl;
  try {
    requestUrl = new URL(req.url, "http://localhost");
  } catch {
    return sendText(res, 400, "Bad Request");
  }

  if (req.method === "GET" && requestUrl.pathname === "/api/health") {
    sendJson(res, 200, {
      ok: true,
      time: new Date().toISOString(),
    });
    return;
  }

  if (req.method === "POST" && requestUrl.pathname === "/api/inquiry") {
    (async () => {
      try {
        const payload = await readJsonBody(req);
        const record = normalizeRecord(payload);
        const mailFallbackUrl = buildMailFallbackUrl(record);
        await persistInquiry(record);
        const mailResult = await deliverMail(record);

        sendJson(res, mailResult.delivered ? 200 : 202, {
          ok: true,
          delivered: Boolean(mailResult.delivered),
          mailFallbackUrl,
          reason: mailResult.reason || null,
          recipient: RECIPIENT_EMAIL,
          stored: true,
        });
      } catch (error) {
        if (error instanceof ValidationError) {
          sendJson(res, 400, {
            ok: false,
            error: error.message,
          });
          return;
        }

        sendJson(res, 500, {
          ok: false,
          error: "internal server error",
        });
      }
    })();
    return;
  }

  if (req.method !== "GET" && req.method !== "HEAD") {
    sendText(res, 405, "Method Not Allowed");
    return;
  }

  const { pathname, search } = requestUrl;
  const canonical = pathname.replace(/(?:\.html|\/)$/, "");
  if (canonical !== pathname && PAGES.has(canonical)) {
    return redirect(res, 308, canonical + search);
  }
  const rule = redirects.get(pathname);
  if (rule) {
    const query = rule.to.startsWith("/") ? search : "";
    return redirect(res, rule.status, rule.to + query);
  }

  const filePath = publicFile(pathname);

  if (!filePath) {
    sendText(res, 404, "Not Found");
    return;
  }

  serveStatic(req, res, filePath);
}

function createServer({ preview = false } = {}) {
  return http.createServer((req, res) => {
    if (preview) res.setHeader("Cache-Control", "no-store");
    if (preview && req.method !== "GET" && req.method !== "HEAD") {
      res.setHeader("Allow", "GET, HEAD");
      sendText(res, 405, "Method Not Allowed");
      return;
    }
    requestHandler(req, res);
  });
}

module.exports = { createServer };

if (require.main === module) {
  const preview = process.argv.includes("--preview");
  const host = preview ? "127.0.0.1" : HOST;
  const server = createServer({ preview });
  server.listen(PORT, host, () => {
    console.log("Website running at http://" + host + ":" + server.address().port);
  });
}
