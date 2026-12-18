// Repassa /t3n/* ao nó da Terminal 3, na mesma origem do site (o nó não libera CORS pro Acervo).
// Só repassa: não lê, não guarda. As chamadas de contrato vão cifradas entre o aparelho e o enclave.
//
// Único cookie que passa: GCLB, o de afinidade do balanceador do Google na frente do nó. A sessão cifrada
// vive numa máquina só; sem o GCLB, cada pedido cai numa máquina e o nó responde "Session not found"
// (medido em 18/12/2026: 2 de 3 tentativas falharam sem ele). Ele não carrega dado da pessoa e fica preso a
// /t3n no navegador. Qualquer outro cookie, de ida ou de volta, é descartado.
const NO_PADRAO = "https://cn-api.sg.testnet.t3n.terminal3.io";
const FORA = new Set(["host", "origin", "referer", "cookie", "content-length", "cf-connecting-ip", "cf-ipcountry", "cf-ray", "cf-visitor", "x-forwarded-for", "x-forwarded-proto", "x-real-ip"]);
const AFINIDADE = /(?:^|;\s*)GCLB=([^;]+)/;

export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  const alvo = (env.T3N_NODE || NO_PADRAO) + url.pathname.replace(/^\/t3n/, "") + url.search;
  const cab = new Headers();
  for (const [k, v] of request.headers) if (!FORA.has(k.toLowerCase())) cab.set(k, v);
  const gclb = (request.headers.get("cookie") || "").match(AFINIDADE);
  if (gclb) cab.set("cookie", `GCLB=${gclb[1]}`);
  const temCorpo = !["GET", "HEAD"].includes(request.method);
  const r = await fetch(alvo, { method: request.method, headers: cab, body: temCorpo ? await request.arrayBuffer() : undefined });
  const volta = new Headers();
  for (const [k, v] of r.headers) if (!/^(content-encoding|content-length|transfer-encoding|access-control-|set-cookie)/i.test(k)) volta.set(k, v);
  for (const c of r.headers.getSetCookie?.() ?? []) {
    const m = c.match(/^GCLB=([^;]+)/);
    if (m) volta.append("set-cookie", `GCLB=${m[1]}; Path=/t3n; HttpOnly; Secure; SameSite=Strict`);
  }
  volta.set("cache-control", "no-store");
  return new Response(r.body, { status: r.status, headers: volta });
}
