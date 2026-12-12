// Controllable HTTP target for end-to-end tests.
//   GET  /health          -> 200 {"status":"ok"} (or 503 while failing)
//   POST /control/fail    -> start failing
//   POST /control/recover -> stop failing
import http from "node:http";

const port = Number(process.env.TARGET_PORT ?? 4010);
let failing = false;

http
  .createServer((req, res) => {
    if (req.method === "POST" && req.url === "/control/fail") failing = true;
    else if (req.method === "POST" && req.url === "/control/recover") failing = false;
    else if (req.url?.startsWith("/health")) {
      res.writeHead(failing ? 503 : 200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(failing ? { status: "unavailable" } : { status: "ok", version: "1.0.0" }));
      return;
    } else if (req.url?.startsWith("/slow")) {
      const ms = Number(new URL(req.url, "http://x").searchParams.get("ms") ?? 800);
      setTimeout(() => res.writeHead(200, { "Content-Type": "application/json" }).end('{"ok":true}'), ms);
      return;
    } else if (req.url?.startsWith("/items")) {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ items: [{ id: 1, price: failing ? 12 : 10 }], generated_at: new Date().toISOString() }));
      return;
    } else {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ failing }));
  })
  .listen(port, "0.0.0.0", () => console.log(`target server on :${port}`));
