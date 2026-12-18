// Acorda o porteiro no GitHub logo depois que a pessoa cria o perfil do cofre.
// Só manda o DID (pseudônimo da Terminal 3); o porteiro confere tudo de novo no registro da T3.
const DID = /^did:t3n:[0-9a-f]{40}$/;

export async function onRequestPost({ request, env }) {
  let did = "";
  try { did = String((await request.json()).did || ""); } catch {}
  if (!DID.test(did)) return Response.json({ ok: false, erro: "did inválido" }, { status: 400 });
  // Um pedido por DID a cada 60 s.
  const cache = caches.default;
  const chave = new Request(`https://acordar.interno/${did}`);
  if (await cache.match(chave)) return Response.json({ ok: true, repetido: true });
  await cache.put(chave, new Response("1", { headers: { "cache-control": "max-age=60" } }));
  const r = await fetch(`https://api.github.com/repos/${env.PORTEIRO_REPO}/actions/workflows/porteiro.yml/dispatches`, {
    method: "POST",
    headers: { authorization: `Bearer ${env.PORTEIRO_TOKEN}`, accept: "application/vnd.github+json", "user-agent": "acervo-tenho-direito", "x-github-api-version": "2022-11-28" },
    body: JSON.stringify({ ref: "main", inputs: { did } }),
  });
  return Response.json({ ok: r.status === 204 }, { status: r.status === 204 ? 202 : 502 });
}
