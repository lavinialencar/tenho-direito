// O agente "Acervo explicador" confere o cofre em nome da pessoa (só com a concessão dela)
// e devolve os vereditos. Quem paga é o agente. Ele nunca vê renda, idade nem nada que a pessoa respondeu.
import { invoke } from "@terminal3/t3n-client";
const DID = /^did:t3n:[0-9a-f]{40}$/;
export async function explicar(request: Request, env: Record<string, string>) {
  let did = "";
  try { did = String(((await request.json()) as any).did || ""); } catch {}
  if (!DID.test(did)) return Response.json({ ok: false, erro: "did inválido" }, { status: 400 });
  const base = env.T3N_NODE || "https://cn-api.sg.testnet.t3n.terminal3.io";
  try {
    const r = (await invoke({ baseUrl: base, apiKey: env.AGENTE_API_KEY, request: { contract_id: env.T3N_CONTRATO, contract_version: env.T3N_CONTRATO_VERSAO || "0.1.0", function_name: "conferir", pii_did: did, input: {} } } as never)) as any;
    return Response.json({ ok: true, resultados: r.resultados ?? [], regras_versao: r.regras_versao });
  } catch (e) {
    return Response.json({ ok: false, erro: String((e as Error)?.message ?? e).slice(0, 200) }, { status: 502 });
  }
}
