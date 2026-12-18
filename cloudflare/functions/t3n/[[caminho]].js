// Repassa /t3n/* ao nó da Terminal 3, na mesma origem do site (o nó não libera CORS pro Acervo).
// Só repassa: não lê, não guarda. As chamadas de contrato vão cifradas entre o aparelho e o enclave.
const NO_PADRAO = "https://cn-api.sg.testnet.t3n.terminal3.io";
const FORA = new Set(["host", "origin", "referer", "cookie", "content-length", "cf-connecting-ip", "cf-ipcountry", "cf-ray", "cf-visitor", "x-forwarded-for", "x-forwarded-proto", "x-real-ip"]);

export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  const alvo = (env.T3N_NODE || NO_PADRAO) + url.pathname.replace(/^\/t3n/, "") + url.search;
  const cab = new Headers();
  for (const [k, v] of request.headers) if (!FORA.has(k.toLowerCase())) cab.set(k, v);
  const temCorpo = !["GET", "HEAD"].includes(request.method);
  const r = await fetch(alvo, { method: request.method, headers: cab, body: temCorpo ? await request.arrayBuffer() : undefined });
  const volta = new Headers();
  for (const [k, v] of r.headers) if (!/^(content-encoding|content-length|transfer-encoding|access-control-|set-cookie)/i.test(k)) volta.set(k, v);
  volta.set("cache-control", "no-store");
  return new Response(r.body, { status: r.status, headers: volta });
}
