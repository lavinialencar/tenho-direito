// Teste de conexão: autentica na T3N (testnet) com a chave da organização e mostra o DID.
// A chave é lida de ~/.config/terminal3/api-key e nunca é impressa.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import {
  T3nClient,
  setEnvironment,
  loadWasmComponent,
  resolveTrustAnchor,
  eth_get_address,
  metamask_sign,
  createEthAuthInput,
} from "@terminal3/t3n-sdk";

const chave = readFileSync(`${homedir()}/.config/terminal3/api-key`, "utf8").trim();

setEnvironment("testnet");
const wasmComponent = await loadWasmComponent();
const address = eth_get_address(chave);

const t3n = new T3nClient({
  trustAnchor: await resolveTrustAnchor("testnet"),
  wasmComponent,
  handlers: { EthSign: metamask_sign(address, undefined, chave) },
});

await t3n.handshake();
const did = await t3n.authenticate(createEthAuthInput(address));
console.log("Conectado como:", did.value);
