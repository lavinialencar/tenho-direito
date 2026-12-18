// Portão do projeto: uma pessoa sem carteira (chave criada no aparelho) entra na T3N,
// vira membro da organização do Acervo e recebe crédito pago pela organização.
// Chaves e estado ficam em ~/.config/terminal3 (fora do Drive e do repositório).
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { randomBytes } from "node:crypto";
import {
  T3nClient,
  setEnvironment,
  loadWasmComponent,
  resolveTrustAnchor,
  eth_get_address,
  metamask_sign,
  createEthAuthInput,
  toBaseUnits,
  formatTokens,
} from "@terminal3/t3n-sdk";

const pasta = `${homedir()}/.config/terminal3`;
const arqEstado = `${pasta}/estado.json`;
const estado: Record<string, string> = existsSync(arqEstado)
  ? JSON.parse(readFileSync(arqEstado, "utf8"))
  : {};
const salvar = () => writeFileSync(arqEstado, JSON.stringify(estado, null, 2), { mode: 0o600 });

setEnvironment("testnet");
const wasmComponent = await loadWasmComponent();
const trustAnchor = await resolveTrustAnchor("testnet");

async function entrar(chave: string) {
  const address = eth_get_address(chave);
  const c = new T3nClient({
    trustAnchor,
    wasmComponent,
    handlers: { EthSign: metamask_sign(address, undefined, chave) },
  });
  await c.handshake();
  const did = (await c.authenticate(createEthAuthInput(address))).value as string;
  return { c, did };
}

const saldo = async (c: T3nClient) => formatTokens((await c.getBalance()).available);

// 1. Admin (chave do Acervo)
const admin = await entrar(readFileSync(`${pasta}/api-key`, "utf8").trim());
console.log("admin:", admin.did, "saldo:", await saldo(admin.c));

// 2. Organização (cria uma vez só)
if (!estado.orgDid) {
  estado.orgDid = String((await admin.c.createOrganisation("Acervo")).value);
  salvar();
  console.log("organização criada:", estado.orgDid);
} else console.log("organização:", estado.orgDid);

// 3. Pessoa de teste com chave descartável
if (!estado.chaveTeste) {
  estado.chaveTeste = "0x" + randomBytes(32).toString("hex");
  salvar();
}
const pessoa = await entrar(estado.chaveTeste);
console.log("pessoa:", pessoa.did, "saldo antes:", await saldo(pessoa.c));

// 4. Org adiciona como membro e paga 1 crédito
await admin.c.addOrganisationMember(estado.orgDid, pessoa.did);
console.log("membro adicionado");
const tx = await admin.c.fundAgent(pessoa.did, toBaseUnits(1), { note: "teste portao" });
console.log("crédito enviado, seq:", tx.seqNo);
console.log("pessoa saldo depois:", await saldo(pessoa.c));
console.log("admin saldo depois:", await saldo(admin.c));
