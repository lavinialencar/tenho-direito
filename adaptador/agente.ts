// O agente "explicador" do Acervo: um só, da organização. Só recebe o que a pessoa
// liberar (conferir) e só vê sim / talvez / não, nunca uma resposta.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import {
  T3nClient, setEnvironment, loadWasmComponent, resolveTrustAnchor, eth_get_address, metamask_sign,
  createEthAuthInput, getNodeUrl, getContractVersion, toBaseUnits, fanOutGrant, invoke, type BoundGrant,
} from "@terminal3/t3n-sdk";
const pasta = `${homedir()}/.config/terminal3`;
const estado = JSON.parse(readFileSync(`${pasta}/estado.json`, "utf8"));
const salvar = () => writeFileSync(`${pasta}/estado.json`, JSON.stringify(estado, null, 2), { mode: 0o600 });
setEnvironment("testnet");
const chave = readFileSync(`${pasta}/api-key`, "utf8").trim();
const address = eth_get_address(chave);
const t3n = new T3nClient({ trustAnchor: await resolveTrustAnchor("testnet"), wasmComponent: await loadWasmComponent(), handlers: { EthSign: metamask_sign(address, undefined, chave) } });
await t3n.handshake();
const adminDid = String((await t3n.authenticate(createEthAuthInput(address))).value);
const contrato = `z:${adminDid.slice(8)}:tenho-direito`;
const saldo = async () => Number((await t3n.getBalance() as any).available) / 1e6;

if (process.argv.includes("--criar")) {
  if (existsSync(`${pasta}/agente-key`)) throw new Error("agente já existe, não crio outro");
  const a = await t3n.createAgent(String(estado.orgDid), "Acervo explicador");
  writeFileSync(`${pasta}/agente-key`, a.apiKey, { mode: 0o600 });
  estado.agenteDid = String(a.agentDid.value ?? a.agentDid);
  salvar();
  await t3n.fundAgent(estado.agenteDid, toBaseUnits(300), { note: "agente explicador do tenho direito" } as never);
  console.log("agente criado e com 300 créditos:", estado.agenteDid.slice(0, 20));
}

if (process.argv.includes("--testar")) {
  const versao = await getContractVersion(getNodeUrl(), contrato);
  const s0 = await saldo();
  await t3n.executeAndDecode({ contract_id: contrato, contract_version: versao, function_name: "guardar", input: { regras_versao: "2026-12-18", resultados: [{ id: "cadunico", resultado: "sim" }, { id: "bolsa_familia", resultado: "sim" }, { id: "bpc", resultado: "nao" }, { id: "tarifa_social", resultado: "sim" }, { id: "isencao_cde", resultado: "nao" }] } });
  const s1 = await saldo();
  console.log(`guardar (admin como pessoa): ${(s0 - s1).toFixed(3)} créditos`);
  await t3n.updateMemberDelegation(fanOutGrant<BoundGrant>({ grantee: estado.agenteDid, contract_id: contrato, scopes: [], allowed_hosts: [] }, ["conferir"]));
  const s2 = await saldo();
  console.log(`concessão ao agente: ${(s1 - s2).toFixed(3)} créditos`);
  try {
    const r = await invoke({ baseUrl: getNodeUrl(), apiKey: readFileSync(`${pasta}/agente-key`, "utf8").trim(), request: { contract_id: contrato, contract_version: versao, function_name: "conferir", pii_did: adminDid, input: {} } }) as any;
    console.log("agente conferiu:", (r.resultados ?? r.result?.resultados ?? []).map((x: any) => `${x.id}=${x.resultado}`).join(" ") || JSON.stringify(r).slice(0, 200));
  } catch (e) { console.log("agente ERRO:", String((e as Error).message).slice(0, 300)); }
  const s3 = await saldo();
  console.log(`saldo do admin mexeu ${(s2 - s3).toFixed(3)} na chamada do agente (esperado 0: quem paga é o agente)`);
  try {
    await invoke({ baseUrl: getNodeUrl(), apiKey: readFileSync(`${pasta}/agente-key`, "utf8").trim(), request: { contract_id: contrato, contract_version: versao, function_name: "guardar", pii_did: adminDid, input: {} } });
    console.log("FALHA DE SEGURANÇA: agente conseguiu guardar");
  } catch { console.log("limite ok: agente não consegue guardar"); }
  await t3n.executeAndDecode({ contract_id: contrato, contract_version: versao, function_name: "esquecer", input: {} });
}
