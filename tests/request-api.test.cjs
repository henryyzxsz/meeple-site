const test = require("node:test");
const assert = require("node:assert");
const Module = require("node:module");

const saved = [], load = Module._load;
Module._load = function (name, ...rest) { return name === "@vercel/blob" ? { put: async (p, body) => { saved.push(JSON.parse(body)); return {}; } } : load.call(this, name, ...rest); };
const handler = require("../api/request.js");
Module._load = load;

let nextIp = 1;
async function send(body, headers = {}, method = "POST") {
  const res = { statusCode: 0, headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.statusCode = c; return this; }, end(t) { this.body = JSON.parse(t); } };
  await handler({ method, body, headers: { host: "themeeple.vercel.app", origin: "https://themeeple.vercel.app", "user-agent": "test", "x-forwarded-for": `10.0.0.${nextIp}`, ...headers } }, res);
  return res;
}
const good = { name: "Sam Lee", email: "sam@example.com", experience: "New to options", why: "Curious", website: "", elapsed: "9000" };

test("a real request is saved, without the IP address or timing", async () => {
  const before = saved.length, r = await send(good);
  assert.strictEqual(r.statusCode, 200);
  assert.strictEqual(r.body.ok, true);
  assert.strictEqual(saved.length, before + 1);
  assert.strictEqual(saved.at(-1).email, "sam@example.com");
  assert.ok(!("elapsed" in saved.at(-1)) && !JSON.stringify(saved.at(-1)).includes("10.0.0."));
  assert.strictEqual(saved.at(-1).kind, "access");
});

test("messages from the contact page are saved and marked as contact", async () => {
  const r = await send({ ...good, kind: "contact", experience: "Feedback", why: "Loved the reveal." });
  assert.strictEqual(r.body.ok, true);
  assert.strictEqual(saved.at(-1).kind, "contact");
  assert.strictEqual(saved.at(-1).why, "Loved the reveal.");
  // Anything else a visitor puts in "kind" is stored as an access request.
  await send({ ...good, kind: "<script>" });
  assert.strictEqual(saved.at(-1).kind, "access");
});

test("bots filling the hidden field or finishing instantly think it worked, but nothing is saved", async () => {
  const before = saved.length;
  for (const body of [{ ...good, website: "spam.example" }, { ...good, elapsed: "200" }]) {
    const r = await send(body);
    assert.strictEqual(r.statusCode, 200);
    assert.strictEqual(r.body.ok, true);
  }
  assert.strictEqual(saved.length, before);
});

test("requests that skip the page, or come from another site, are refused", async () => {
  const before = saved.length;
  assert.strictEqual((await send({ ...good, elapsed: undefined })).statusCode, 400);
  assert.strictEqual((await send({ ...good, elapsed: "soon" })).statusCode, 400);
  assert.strictEqual((await send(good, { origin: "https://spam.example" })).statusCode, 403);
  assert.strictEqual((await send(good, { origin: "not a url" })).statusCode, 403);
  assert.strictEqual((await send(good, {}, "GET")).statusCode, 405);
  assert.strictEqual(saved.length, before);
});

test("bad names and emails get a clear message", async () => {
  nextIp++;
  for (const body of [{ ...good, name: " " }, { ...good, email: "nope" }, { ...good, email: "a@b" }]) {
    const r = await send(body);
    assert.strictEqual(r.statusCode, 400);
    assert.match(r.body.error, /valid email/);
  }
});

test("one visitor is limited to five requests per ten minutes", async () => {
  nextIp += 2;
  const before = saved.length, codes = [];
  for (let i = 0; i < 7; i++) codes.push((await send(good)).statusCode);
  assert.deepStrictEqual(codes, [200, 200, 200, 200, 200, 429, 429]);
  assert.strictEqual(saved.length, before + 5);
  nextIp++;
  assert.strictEqual((await send(good)).statusCode, 200, "another visitor isn't affected");
});
