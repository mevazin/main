// Runs sw.js against a pretend network: weak signal, offline, and normal.
import { readFileSync } from "node:fs";
import vm from "node:vm";
const src = readFileSync(new URL("../sw.js", import.meta.url), "utf8");
const strip = (u) => u.split("?")[0];
function run({ net, cached }) {
  const handlers = {}, puts = [], waits = [];
  const find = (req, o) => { const u = typeof req === "string" ? "https://a.test/" + req : req.url;
    return cached[u] || (o && o.ignoreSearch && cached[strip(u)]) || undefined; };
  const self = { location: { origin: "https://a.test" }, addEventListener: (n, f) => { handlers[n] = f; } };
  const ctx = { self, URL, Promise, setTimeout: (f, ms) => setTimeout(f, ms / 100), clearTimeout, console, fetch: net, Response: { error: () => "ERROR" },
    caches: { match: async (r, o) => find(r, o), open: async () => ({ put: async (r, v) => { puts.push([r.url, v]); } }) } };
  vm.runInNewContext(src, ctx);
  return async (url, mode = "navigate", destination = "document") => {
    let answer; const req = { method: "GET", url: "https://a.test/" + url, mode, destination };
    handlers.fetch({ request: req, respondWith: (p) => { answer = p; }, waitUntil: (p) => waits.push(p) });
    const t = Date.now(), got = await answer;
    return { got: got && got.body || got, ms: Date.now() - t, puts, done: () => Promise.all(waits) };
  };
}
const res = (b) => ({ ok: true, body: b, clone: () => ({ body: b }) });
const after = (ms, v) => () => new Promise((ok, no) => setTimeout(() => (v ? ok(res(v)) : no(new Error("net"))), ms));
const C = { "https://a.test/index.html": "old index", "https://a.test/": "old index", "https://a.test/yol.html": "old yol" };
let bad = 0;
const t = (name, ok, info) => { if (!ok) bad++; console.log((ok ? "ok   " : "FAIL ") + name + (ok ? "" : " " + JSON.stringify(info))); };
let r = await run({ net: after(1, "new"), cached: C })(""); t("normal network: new page", r.got === "new", r);
await r.done(); t("new page is saved", r.puts.length === 1, r.puts);
r = await run({ net: after(300, "new"), cached: C })(""); t("weak signal: saved page after the limit", r.got === "old index" && r.ms < 200, r);
await r.done(); t("the late page is still saved for next time", r.puts.length === 1, r.puts);
r = await run({ net: after(300, "new"), cached: {} })(""); t("weak signal, nothing saved: waits for the network", r.got === "new", r);
r = await run({ net: after(1), cached: C })(""); t("offline: saved page", r.got === "old index", r);
r = await run({ net: after(100), cached: C })("yol.html?embed=1&lang=tr", "navigate", "iframe"); t("Yol frame: its own saved page", r.got === "old yol", r);
r = await run({ net: after(1), cached: { "https://a.test/index.html": "old index" } })("yol.html?embed=1", "navigate", "iframe"); t("offline frame never shows the app inside itself", r.got === "ERROR", r);
r = await run({ net: after(1), cached: C })("x.js", "no-cors", "script"); t("offline: a missing script is an error, not the app", r.got === "ERROR", r);
r = await run({ net: after(1), cached: C })("piyasa/"); t("offline: a page never saved is an error, not the app at the wrong address", r.got === "ERROR", r);
console.log("sw-sim:", bad ? bad + " failed" : "all passed"); process.exit(bad ? 1 : 0);
