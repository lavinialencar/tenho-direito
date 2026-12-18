// Lê, como admin do Acervo, o registro de atividade e o saldo: base do painel público.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { T3nClient, setEnvironment, loadWasmComponent, resolveTrustAnchor, eth_get_address, metamask_sign, createEthAuthInput, formatTokens } from "@terminal3/t3n-sdk";
const pasta = `${homedir()}/.config/terminal3`;
const estado = JSON.parse(readFileSync(`${pasta}/estado.json`, "utf8"));
setEnvironment("testnet");
const chave = readFileSync(`${pasta}/api-key`, "utf8").trim();
const address = eth_get_address(chave);
const t3n = new T3nClient({ trustAnchor: await resolveTrustAnchor("testnet"), wasmComponent: await loadWasmComponent(), handlers: { EthSign: metamask_sign(address, undefined, chave) } });
await t3n.handshake();
await t3n.authenticate(createEthAuthInput(address));
const saldo = await t3n.getBalance();
console.log("saldo admin:", formatTokens(BigInt((saldo as any).available)));
const log = await t3n.getActivityLog({ limit: 50 } as never) as any;
console.log("chaves do relatório:", Object.keys(log));
const linhas = log.entries ?? [];
console.log("linhas:", linhas.length, "next_seq:", log.next_seq);
for (const e of linhas.slice(0, 12)) console.log(JSON.stringify(e).slice(0, 330));
const dids = new Set(linhas.map((e: any) => e.on_behalf_of ?? e.actor ?? e.caller));
console.log("DIDs distintos na página:", dids.size);
const uso = await t3n.getUsage({ limit: 10 } as never) as any;
for (const u of (uso.entries ?? []).slice(0, 10)) console.log("uso:", JSON.stringify(u).slice(0, 260));
console.log("linha completa:", JSON.stringify(linhas[0]));
const dist: Record<string, number> = {};
for (const e of linhas) { const k = `${e.caller_type}|${e.on_behalf_of?.slice(8, 16)}|${e.contract ?? e.contract_id}|${e.function ?? e.function_name}|${e.outcome}`; dist[k] = (dist[k] ?? 0) + 1; }
console.log(dist);
console.log("uso, chaves:", Object.keys(uso), "saldo:", JSON.stringify(uso.balance));
for (const u of (uso.entries ?? [])) console.log("uso:", JSON.stringify(u).slice(0, 300));
