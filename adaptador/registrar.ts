// Registra o contrato tenho-direito no cofre da Terminal 3 (testnet), cria o mapa
// privado "resultados" e faz uma chamada de teste como o próprio Acervo. O mapa "respostas",
// da versão 0.1.0, passa a apontar pro contrato novo só pra que "esquecer" consiga apagá-lo.
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import {
  T3nClient, TenantClient, setEnvironment, loadWasmComponent, resolveTrustAnchor,
  eth_get_address, metamask_sign, createEthAuthInput, getNodeUrl, getContractVersion,
} from "@terminal3/t3n-sdk";

const pasta = `${homedir()}/.config/terminal3`;
const estado = JSON.parse(readFileSync(`${pasta}/estado.json`, "utf8"));
const WASM = new URL("../contrato/target/wasm32-wasip2/release/tenho_direito.wasm", import.meta.url);
const TAIL = "tenho-direito";
const VERSAO = process.env.VERSAO ?? "0.2.0";
const MAPAS = ["resultados", "respostas"];

setEnvironment("testnet");
const wasmComponent = await loadWasmComponent();
const chave = readFileSync(`${pasta}/api-key`, "utf8").trim();
const address = eth_get_address(chave);
const BASE = process.env.T3N_BASE; // opcional: passar pelo repetidor
const t3n = new T3nClient({
  ...(BASE ? { baseUrl: BASE } : {}),
  trustAnchor: await resolveTrustAnchor("testnet"),
  wasmComponent,
  handlers: { EthSign: metamask_sign(address, undefined, chave) },
});
await t3n.handshake();
const tenantDid = (await t3n.authenticate(createEthAuthInput(address))).value as string;
const tenant = new TenantClient({ t3n, tenantDid, baseUrl: getNodeUrl(), environment: "testnet" } as never);
const contrato = `z:${tenantDid.slice("did:t3n:".length)}:${TAIL}`;

if (process.argv.includes("--registrar")) {
  const r = await tenant.contracts.register({ tail: TAIL, version: VERSAO, wasm: readFileSync(WASM) });
  const contractId = (r as { contract_id: number }).contract_id;
  console.log(`registrado ${contrato} v${VERSAO}, contract_id ${contractId}`);
  estado.contrato = contrato;
  estado.contractIds = { ...(estado.contractIds ?? {}), [VERSAO]: contractId };
  writeFileSync(`${pasta}/estado.json`, JSON.stringify(estado, null, 2), { mode: 0o600 });
  const acl = { writers: { only: [contractId] }, readers: { only: [contractId] } };
  for (const MAPA of MAPAS) {
    try {
      await tenant.maps.create({ tail: MAPA, visibility: "private", ...acl } as never);
      console.log(`mapa z:…:${MAPA} criado, só o contrato ${contractId} lê e escreve`);
    } catch (e) {
      if (!/already.?exists/i.test(String((e as Error).message))) throw e;
      await tenant.maps.update(MAPA, acl as never);
      console.log(`mapa ${MAPA} já existia, agora aponta pro contrato ${contractId}`);
    }
  }
}

if (process.argv.includes("--testar")) {
  const antes = BigInt((await t3n.getBalance() as any).available);
  const versao = await getContractVersion(BASE ?? getNodeUrl(), contrato);
  const chamar = (function_name: string, input?: unknown) =>
    t3n.executeAndDecode({ contract_id: contrato, contract_version: versao, function_name, input });
  const resultado = { regras_versao: "2026-12-18", resultados: [
    { id: "cadunico", resultado: "sim" }, { id: "bolsa_familia", resultado: "sim" }, { id: "bpc", resultado: "nao" },
    { id: "tarifa_social", resultado: "sim" }, { id: "isencao_cde", resultado: "nao" }] };
  const g = (await chamar("guardar", resultado)) as { resultados: Array<{ id: string; resultado: string }> };
  console.log("guardar:", g.resultados.map((x) => `${x.id}=${x.resultado}`).join(" "));
  const c = (await chamar("conferir", {})) as { resultados: Array<{ id: string; resultado: string }>; custom: unknown };
  console.log("conferir:", c.resultados.map((x) => `${x.id}=${x.resultado}`).join(" "), JSON.stringify(c.custom));
  console.log("esquecer:", JSON.stringify(await chamar("esquecer", {})));
  const depois = BigInt((await t3n.getBalance() as any).available);
  console.log(`custo das 3 chamadas: ${antes - depois} unidades base (${Number(antes - depois) / 1e6} créditos)`);
}
