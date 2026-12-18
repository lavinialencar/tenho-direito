import { T3nClient, setEnvironment, loadWasmComponent, resolveTrustAnchor, eth_get_address, metamask_sign, createEthAuthInput } from "@terminal3/t3n-sdk";
export async function testar() {
  const t: Record<string, number | string> = {};
  const t0 = Date.now();
  setEnvironment("testnet");
  const wasmComponent = await loadWasmComponent();
  t.wasm_ms = Date.now() - t0;
  const trustAnchor = await resolveTrustAnchor("testnet");
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const chave = "0x" + [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  const address = eth_get_address(chave);
  const t3n = new T3nClient({ trustAnchor, wasmComponent, handlers: { EthSign: metamask_sign(address, undefined, chave) } });
  await t3n.handshake();
  t.handshake_ms = Date.now() - t0;
  const did = await t3n.authenticate(createEthAuthInput(address));
  t.auth_ms = Date.now() - t0;
  t.did = String((did as any).value ?? did).slice(0, 20);
  return t;
}
