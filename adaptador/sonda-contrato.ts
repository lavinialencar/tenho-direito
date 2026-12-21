// Sonda: um DID qualquer (chave descartável, sem perfil, sem crédito) consegue chamar o contrato?
import { randomBytes } from "node:crypto";
import { T3nClient, setEnvironment, loadWasmComponent, resolveTrustAnchor, eth_get_address, metamask_sign, createEthAuthInput, getNodeUrl, getContractVersion } from "@terminal3/t3n-sdk";
setEnvironment("testnet");
const chave = "0x" + randomBytes(32).toString("hex");
const address = eth_get_address(chave);
const t3n = new T3nClient({ trustAnchor: await resolveTrustAnchor("testnet"), wasmComponent: await loadWasmComponent(), handlers: { EthSign: metamask_sign(address, undefined, chave) } });
await t3n.handshake();
const did = (await t3n.authenticate(createEthAuthInput(address))).value;
console.log("DID descartável:", String(did).slice(0, 20));
const contrato = "z:0ebb6f21ba7240d8d503d3ab1fcaead6da63a4ce:tenho-direito";
const versao = await getContractVersion(getNodeUrl(), contrato);
try {
  const r = await t3n.executeAndDecode({ contract_id: contrato, contract_version: versao, function_name: "guardar", input: { regras_versao: "2026-12-18", resultados: [{ id: "cadunico", resultado: "sim" }, { id: "bolsa_familia", resultado: "sim" }, { id: "bpc", resultado: "nao" }, { id: "tarifa_social", resultado: "sim" }, { id: "isencao_cde", resultado: "nao" }] } });
  console.log("PASSOU:", JSON.stringify(r).slice(0, 200));
} catch (e) { console.log("ERRO:", String((e as Error).message).slice(0, 500)); }
