// Repetidor de teste: repassa os pedidos ao nó da Terminal 3 sem ler nem guardar nada.
// Em produção, o mesmo papel é de uma Cloudflare Pages Function em acervodocs.com/t3n.
// A sessão é cifrada entre o aparelho e o enclave (ML-KEM com atestação), então o
// repetidor só vê bytes cifrados nas chamadas de contrato.
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const NO = process.env.T3N_NODE ?? "https://cn-api.sg.testnet.t3n.terminal3.io";
const PORTA = Number(process.env.PORTA ?? 8787);
const ORIGENS = new Set(["http://localhost:5173", "http://localhost:8787", "https://acervodocs.com"]);
let pedidos = 0;
const PAGINA = process.env.PAGINA; // pasta servida em /pagina/ (mesma origem, sem CORS)
const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".wasm": "application/wasm", ".json": "application/json", ".css": "text/css" };

http
  .createServer(async (req, res) => {
    const origem = req.headers.origin;
    const cors = origem && ORIGENS.has(origem)
      ? { "access-control-allow-origin": origem, "access-control-allow-credentials": "true", vary: "origin" }
      : {};
    if (PAGINA && req.url.startsWith("/pagina/")) {
      const rel = normalize(decodeURIComponent(req.url.split("?")[0].slice(8)) || "index.html").replace(/^(\.\.[\/])+/, "");
      try {
        const corpo = await readFile(join(PAGINA, rel));
        res.writeHead(200, { "content-type": TIPOS[extname(rel)] ?? "application/octet-stream" });
        return res.end(corpo);
      } catch { res.writeHead(404); return res.end("não achei"); }
    }
    if (req.method === "OPTIONS") {
      res.writeHead(204, { ...cors, "access-control-allow-methods": "GET, POST", "access-control-allow-headers": req.headers["access-control-request-headers"] ?? "content-type" });
      return res.end();
    }
    const corpo = [];
    for await (const parte of req) corpo.push(parte);
    const cabecalhos = { ...req.headers };
    delete cabecalhos.host; delete cabecalhos.origin; delete cabecalhos.referer; delete cabecalhos["content-length"];
    const r = await fetch(NO + req.url, { method: req.method, headers: cabecalhos, body: corpo.length ? Buffer.concat(corpo) : undefined });
    const volta = Object.fromEntries([...r.headers].filter(([k]) => !["content-encoding", "content-length", "transfer-encoding"].includes(k) && !k.startsWith("access-control")));
    pedidos++;
    res.writeHead(r.status, { ...volta, ...cors });
    res.end(Buffer.from(await r.arrayBuffer()));
  })
  .listen(PORTA, () => console.log(`repetidor em http://localhost:${PORTA} -> ${NO}`));

process.on("SIGTERM", () => { console.log(`pedidos repassados: ${pedidos}`); process.exit(0); });
