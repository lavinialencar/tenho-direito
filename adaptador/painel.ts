// Painel de tração: roda no GitHub Actions depois do porteiro (workflow painel).
// Lê o registro de atividade da Terminal 3 como admin do Acervo e grava traction.json,
// que a página acervodocs.com/tenho-direito/tracao mostra. Só sai contagem: nenhum DID
// inteiro, nenhum dado da pessoa. Os DIDs da autora (testes dela) ficam numa linha à parte,
// pelo sha256 em autora.txt; o admin e o agente do Acervo não contam como pessoa.
//
// Variáveis: T3N_ADMIN_KEY (segredo), T3N_ORG_DID. Saída: caminho no 1º argumento
// (padrão ../traction.json).
import { readFileSync, existsSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import {
  T3nClient, setEnvironment, loadWasmComponent, resolveTrustAnchor,
  eth_get_address, metamask_sign, createEthAuthInput,
} from "@terminal3/t3n-sdk";

const local = `${homedir()}/.config/terminal3`;
const chave = (process.env.T3N_ADMIN_KEY ?? (existsSync(`${local}/api-key`) ? readFileSync(`${local}/api-key`, "utf8") : "")).trim();
if (!chave) throw new Error("faltou T3N_ADMIN_KEY");
const saida = process.argv[2] ?? "../traction.json";

// Custo medido em 18/12/2026 (README, seção Costs). Estimativa, não leitura da cobrança.
const CUSTO: Record<string, number> = { guardar: 90.8, conferir: 57, "member-delegation-update": 190.5 };
const DESDE = Date.UTC(2026, 11, 18); // 1ª rodada real do cofre

setEnvironment("testnet");
const address = eth_get_address(chave);
const t3n = new T3nClient({ trustAnchor: await resolveTrustAnchor("testnet"), wasmComponent: await loadWasmComponent(), handlers: { EthSign: metamask_sign(address, undefined, chave) } });
await t3n.handshake();
const adminDid = String((await t3n.authenticate(createEthAuthInput(address))).value);
const contrato = `z:${adminDid.slice(8)}`; // contratos do Acervo começam com o DID do admin

const linhas: any[] = [];
let antes: number | undefined;
do {
  const pg = (await t3n.getActivityLog({ limit: 200, from_ms: DESDE, ...(antes !== undefined ? { before_seq: antes } : {}) } as never)) as any;
  linhas.push(...(pg.entries ?? []));
  antes = pg.next_seq ?? undefined;
} while (antes !== undefined && linhas.length < 50000);

const hash = (d: string) => createHash("sha256").update(d).digest("hex");
const autora = new Set(existsSync("autora.txt") ? readFileSync("autora.txt", "utf8").split("\n").map((l) => l.trim()).filter((l) => /^[0-9a-f]{64}$/.test(l)) : []);
const quem = (did: string) => did === adminDid ? "admin" : autora.has(hash(did)) ? "autora" : "fora";

type Grupo = { pessoas: Set<string>; guardar: number; conferir: number; agente: number; creditos: number };
const novo = (): Grupo => ({ pessoas: new Set(), guardar: 0, conferir: 0, agente: 0, creditos: 0 });
const g = { fora: novo(), autora: novo() };
const primeiroDia = new Map<string, string>();
let ultimo: any = null;

for (const e of linhas) {
  if (!ultimo || Number(e.seq_no) > Number(ultimo.seq_no)) ultimo = e;
  if (e.outcome !== "success") continue;
  const dono = String(e.on_behalf_of ?? e.actor ?? "");
  const tipo = quem(dono);
  if (tipo === "admin") continue;
  const grupo = g[tipo];
  const doCofre = String(e.contract ?? "").startsWith(contrato);
  if (doCofre && e.function === "guardar" && e.caller_type === "human") {
    grupo.pessoas.add(dono);
    grupo.guardar++;
    const dia = new Date(Number(e.timestamp_ms)).toISOString().slice(0, 10);
    if (tipo === "fora" && (!primeiroDia.has(dono) || dia < primeiroDia.get(dono)!)) primeiroDia.set(dono, dia);
  }
  if (doCofre && e.function === "conferir") e.caller_type === "agent" ? grupo.agente++ : grupo.conferir++;
  grupo.creditos += (doCofre || e.function === "member-delegation-update") ? (CUSTO[e.function] ?? 0) : 0;
}

const porDia: Record<string, number> = {};
for (const dia of primeiroDia.values()) porDia[dia] = (porDia[dia] ?? 0) + 1;
const resumo = (x: Grupo) => ({ pessoas: x.pessoas.size, guardar: x.guardar, conferir: x.conferir, agente: x.agente, creditos_estimados: Math.round(x.creditos) });

const dados = {
  atualizado: new Date().toISOString(),
  fonte: "Terminal 3 testnet, registro de atividade lido pelo admin da organização Acervo",
  contrato: "tenho-direito 0.2.0",
  desde: new Date(DESDE).toISOString().slice(0, 10),
  fora: resumo(g.fora),
  autora: resumo(g.autora),
  novas_por_dia: Object.fromEntries(Object.entries(porDia).sort()),
  ultima_linha: ultimo ? { seq_no: ultimo.seq_no, hash: ultimo.hash, em: new Date(Number(ultimo.timestamp_ms)).toISOString() } : null,
  custo_por_chamada: CUSTO,
};
writeFileSync(saida, JSON.stringify(dados, null, 2) + "\n");
console.log(`painel: ${dados.fora.pessoas} pessoas de fora, ${dados.autora.pessoas} da autora, ${linhas.length} linhas lidas`);
process.exit(0);
