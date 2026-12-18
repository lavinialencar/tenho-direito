// Portão do navegador: o SDK da Terminal 3 carrega o WASM, faz o aperto de mão
// atestado e autentica dentro de uma página, passando pelo repetidor da mesma origem.
import { T3nClient, setEnvironment, loadWasmComponent, resolveTrustAnchor, eth_get_address, metamask_sign, createEthAuthInput } from "@terminal3/t3n-sdk";

const passos: string[] = [];
const marca = (s: string) => { passos.push(s); document.getElementById("log")!.textContent = passos.join("\n"); };
(window as any).__resultado = { pronto: false, passos };

try {
  const t0 = performance.now();
  setEnvironment("testnet");
  const wasmComponent = await loadWasmComponent();
  marca(`wasm carregado em ${Math.round(performance.now() - t0)} ms`);
  const trustAnchor = await resolveTrustAnchor("testnet", { baseUrl: location.origin + "/t3n" }); // manifesto assinado: o SDK confere a assinatura
  marca("âncora de confiança resolvida");
  // Chave descartável gerada aqui mesmo: nada sensível entra na página.
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const chave = "0x" + [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  const address = eth_get_address(chave);
  const t3n = new T3nClient({ baseUrl: location.origin + "/t3n", trustAnchor, wasmComponent, handlers: { EthSign: metamask_sign(address, undefined, chave) } });
  await t3n.handshake();
  marca("aperto de mão com o enclave ok");
  const did = await t3n.authenticate(createEthAuthInput(address));
  marca(`autenticado: ${String((did as any).value ?? did).slice(0, 20)}…`);
  marca(`total ${Math.round(performance.now() - t0)} ms`);
  (window as any).__resultado.ok = true;
} catch (e) {
  marca("ERRO: " + String((e as Error)?.message ?? e).slice(0, 400));
  (window as any).__resultado.ok = false;
}
(window as any).__resultado.pronto = true;
