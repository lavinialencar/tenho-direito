// Porteiro: roda no GitHub Actions (grátis). Acha quem criou perfil apontando pro Acervo,
// põe na organização (se ainda não entrou sozinho) e dá o crédito do cofre uma vez só.
// Desde 21/12/2026: o cadastro com a organização já faz a pessoa entrar como membro, então
// "já é membro" não quer dizer "já recebeu". Quem recebeu fica em pagos.txt (sha256 do DID),
// guardado no cache do Actions; pagos-inicial.txt tem quem recebeu antes disso.
// Não recebe dado da pessoa: lê o registro de atividade da própria Terminal 3.
// O log do GitHub é público, então só sai contagem, nunca DID inteiro.
//
// Variáveis: T3N_ADMIN_KEY (segredo), T3N_ORG_DID, CREDITO (padrão 400),
// LIMITE_DIA (padrão 40), PEDIDO_DID (opcional, vindo do Cloudflare).
import { readFileSync, existsSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import {
  T3nClient, SessionOrgDataClient, setEnvironment, loadWasmComponent, resolveTrustAnchor,
  eth_get_address, metamask_sign, createEthAuthInput, getNodeUrl, toBaseUnits,
} from "@terminal3/t3n-sdk";

const local = `${homedir()}/.config/terminal3`;
const chave = (process.env.T3N_ADMIN_KEY ?? (existsSync(`${local}/api-key`) ? readFileSync(`${local}/api-key`, "utf8") : "")).trim();
const orgDid = process.env.T3N_ORG_DID ?? JSON.parse(readFileSync(`${local}/estado.json`, "utf8")).orgDid;
const CREDITO = Number(process.env.CREDITO ?? 400);
const LIMITE_DIA = Number(process.env.LIMITE_DIA ?? 40);
const SECO = process.argv.includes("--seco"); // só mostra, não mexe em nada
if (!chave || !orgDid) throw new Error("faltou T3N_ADMIN_KEY ou T3N_ORG_DID");

const curto = (d: string) => `${d.slice(8, 14)}…`;
const ehDid = (d: string) => /^did:t3n:[0-9a-f]{40}$/.test(d);

setEnvironment("testnet");
const address = eth_get_address(chave);
const t3n = new T3nClient({ trustAnchor: await resolveTrustAnchor("testnet"), wasmComponent: await loadWasmComponent(), handlers: { EthSign: metamask_sign(address, undefined, chave) } });
await t3n.handshake();
const adminDid = String((await t3n.authenticate(createEthAuthInput(address))).value);
const orgData = new SessionOrgDataClient(t3n as never, getNodeUrl());

// Membros atuais
const membros = new Set<string>([adminDid]);
let cursor: string | undefined;
do {
  const p = await orgData.listHumanMembers({ orgDid, ...(cursor ? { cursor } : {}) });
  for (const m of p.members) membros.add(m.did);
  cursor = p.next_cursor;
} while (cursor);

// Últimas 24 h do registro da organização
const desde = Date.now() - 24 * 3600 * 1000;
const linhas: any[] = [];
let antes: number | undefined;
do {
  const pg = (await t3n.getActivityLog({ limit: 200, from_ms: desde, ...(antes !== undefined ? { before_seq: antes } : {}) } as never)) as any;
  linhas.push(...(pg.entries ?? []));
  antes = pg.next_seq ?? undefined;
} while (antes !== undefined);

const pagosHoje = linhas.filter((e) => e.function === "fund-agent" && e.outcome === "success" && e.actor === adminDid).length;
const candidatos = new Set<string>();
for (const e of linhas) {
  if (e.function === "user-upsert" && e.outcome === "success" && e.actor !== adminDid && (!e.org || e.org === orgDid)) candidatos.add(e.actor);
}
const pedido = process.env.PEDIDO_DID?.trim();
if (pedido && ehDid(pedido)) candidatos.add(pedido);
const hash = (d: string) => createHash("sha256").update(d).digest("hex");
const lerLista = (f: string) => existsSync(f) ? readFileSync(f, "utf8").split("\n").map((l) => l.trim()).filter((l) => /^[0-9a-f]{64}$/.test(l)) : [];
const pagos = new Set<string>([...lerLista("pagos-inicial.txt"), ...lerLista("pagos.txt")]);
const novos = [...candidatos].filter((d) => ehDid(d) && !pagos.has(hash(d)));

console.log(`membros: ${membros.size - 1} | perfis novos nas 24 h: ${candidatos.size} | a liberar: ${novos.length} | pagos nas 24 h: ${pagosHoje}/${LIMITE_DIA}`);

let feitos = 0;
for (const did of novos) {
  if (pagosHoje + feitos >= LIMITE_DIA) { console.log("limite do dia atingido, o resto fica pra amanhã"); break; }
  if (SECO) { console.log(`(seco) liberaria ${curto(did)}`); continue; }
  const entrouAgora = !membros.has(did);
  if (entrouAgora) {
    try {
      await t3n.addOrganisationMember(orgDid, did);
    } catch (e) {
      // Sem perfil ou perfil de outro lugar: não é nosso.
      console.log(`${curto(did)} recusado na entrada: ${String((e as Error).message).slice(0, 120)}`);
      continue;
    }
  }
  try {
    await t3n.fundAgent(did, toBaseUnits(CREDITO), { note: "tenho direito: cofre da pessoa" } as never);
    feitos++;
    pagos.add(hash(did));
    console.log(`${curto(did)} liberado com ${CREDITO} créditos`);
  } catch (e) {
    // Desfaz a entrada pra próxima rodada tentar de novo.
    console.log(`${curto(did)} entrou mas o crédito falhou, desfazendo: ${String((e as Error).message).slice(0, 120)}`);
    if (entrouAgora) await t3n.removeOrganisationMember(orgDid, did).catch(() => {});
  }
}
if (!SECO) writeFileSync("pagos.txt", [...pagos].join("\n") + "\n");
console.log(`liberados agora: ${feitos}`);
