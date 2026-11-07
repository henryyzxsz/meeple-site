// Local preview: `npm run dev`, then open http://localhost:4173.
// Serves dist/ like Vercel does, using vercel.json for redirects and headers, and runs the API routes that need no keys
// (news, markets, premarket, replay, and the request form, which only logs here). Dashboard and paper-bot data need Vercel's keys, so they 404 locally.
const http = require("http"), fs = require("fs"), path = require("path"), zlib = require("zlib"), Module = require("module");
const root = path.join(__dirname, ".."), dist = path.join(root, "dist"), port = Number(process.env.PORT) || 4173;
const config = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".ico": "image/x-icon", ".txt": "text/plain", ".xml": "application/xml", ".webmanifest": "application/manifest+json" };

// The request form saves to Vercel Blob in production. Here it just logs that it would have saved.
const load = Module._load;
Module._load = function (name, ...rest) { return name === "@vercel/blob" ? { put: async p => (console.log("preview form save", p), {}) } : load.call(this, name, ...rest); };

const routes = Object.fromEntries(["news", "markets", "premarket", "replay", "request"].map(n => [`/api/${n}`, require(path.join(root, "api", `${n}.js`))]));
const matches = (source, url) => new RegExp("^" + source.replace("(.*)", ".*") + "$").test(url);

http.createServer((req, res) => {
  const url = new URL(req.url, "http://localhost"), route = routes[url.pathname];
  for (const rule of config.headers || []) if (matches(rule.source, url.pathname)) for (const h of rule.headers) res.setHeader(h.key, h.value);
  const redirect = (config.redirects || []).find(r => r.source === url.pathname);
  if (redirect) { res.statusCode = redirect.permanent ? 308 : 307; res.setHeader("location", redirect.destination); return res.end(); }
  if (route) {
    req.query = Object.fromEntries(url.searchParams);
    res.status = code => { res.statusCode = code; return res; };
    let raw = "";
    req.on("data", d => raw += d);
    req.on("end", () => { req.body = raw; Promise.resolve(route(req, res)).catch(() => { res.statusCode = 500; res.end("{}"); }); });
    return;
  }
  let file = path.join(dist, url.pathname === "/" ? "index.html" : url.pathname), code = 200;
  if (!path.extname(file)) file += ".html";
  if (!file.startsWith(dist) || !fs.existsSync(file)) { file = path.join(dist, "404.html"); code = 404; }
  res.statusCode = code;
  const ext = path.extname(file);
  res.setHeader("content-type", types[ext] || "application/octet-stream");
  if (![".html", ".js", ".css", ".json", ".svg"].includes(ext)) return fs.createReadStream(file).pipe(res);
  res.setHeader("content-encoding", "gzip"); // Vercel compresses these too, so local speed tests stay fair.
  fs.createReadStream(file).pipe(zlib.createGzip()).pipe(res);
}).listen(port, "127.0.0.1", () => console.log(`Meeple preview on http://localhost:${port}`));
