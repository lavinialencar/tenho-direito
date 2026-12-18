// Sonda: a pessoa da chave descartável consegue criar perfil sem e-mail?
// Testa 2 caminhos: perfil simples, e perfil com ethDerived + becomeDevTenant.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { randomBytes } from "node:crypto";
import {
  T3nClient, setEnvironment, loadWasmComponent, resolveTrustAnchor,
  eth_get_address, metamask_sign, createEthAuthInput,
} from "@terminal3/t3n-sdk";

setEnvironment("testnet");
const wasmComponent = await loadWasmComponent();
const trustAnchor = await resolveTrustAnchor("testnet");
const estado = JSON.parse(readFileSync(`${homedir()}/.config/terminal3/estado.json`, "utf8"));

async function tentar(rotulo: string, ethDerived: boolean, becomeDevTenant: boolean) {
  const chave = "0x" + randomBytes(32).toString("hex");
  const address = eth_get_address(chave);
  const c = new T3nClient({ trustAnchor, wasmComponent, handlers: { EthSign: metamask_sign(address, undefined, chave) } });
  await c.handshake();
  const did = (await c.authenticate(createEthAuthInput(address, ethDerived ? { ethDerived: true } : undefined))).value;
  try {
    const r = await c.submitUserInput({
      profile: { country_of_residence: "BR" },
      organisationDid: estado.orgDid,
      ...(becomeDevTenant ? { becomeDevTenant: true } : {}),
    });
    console.log(rotulo, did, "OK:", JSON.stringify(r));
  } catch (e: any) {
    console.log(rotulo, did, "RECUSADO:", e?.kind ?? "", e?.code ?? "", String(e?.detail ?? e?.message).slice(0, 200));
  }
}

await tentar("1 perfil simples        ", false, false);
await tentar("2 ethDerived+devTenant  ", true, true);
