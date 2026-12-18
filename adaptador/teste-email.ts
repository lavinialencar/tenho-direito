// Teste real: pessoa entra com e-mail (código), vira usuária, entra na organização
// do Acervo e recebe crédito pago por ela. O código é lido de ~/.config/terminal3/otp.txt.
import { readFileSync, existsSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import {
  T3nClient, setEnvironment, loadWasmComponent, resolveTrustAnchor,
  eth_get_address, metamask_sign, createEthAuthInput, createEmailOtpAuthInput,
  toBaseUnits, formatTokens,
} from "@terminal3/t3n-sdk";

const pasta = `${homedir()}/.config/terminal3`;
const arqOtp = `${pasta}/otp.txt`;
const estado = JSON.parse(readFileSync(`${pasta}/estado.json`, "utf8"));
const email = process.argv[2];
if (existsSync(arqOtp)) unlinkSync(arqOtp);

setEnvironment("testnet");
const wasmComponent = await loadWasmComponent();
const trustAnchor = await resolveTrustAnchor("testnet");
const saldo = async (c: T3nClient) => formatTokens((await c.getBalance()).available);

// Admin do Acervo
const chave = readFileSync(`${pasta}/api-key`, "utf8").trim();
const addr = eth_get_address(chave);
const admin = new T3nClient({ trustAnchor, wasmComponent, handlers: { EthSign: metamask_sign(addr, undefined, chave) } });
await admin.handshake();
await admin.authenticate(createEthAuthInput(addr));

// Pessoa com e-mail
const pessoa = new T3nClient({ trustAnchor, wasmComponent });
await pessoa.handshake();
console.log("pedindo código por e-mail...");
const did = (await pessoa.authenticate(createEmailOtpAuthInput({
  email,
  getOtpCode: async () => {
    const t0 = Date.now();
    const rl = (await import("node:readline/promises")).createInterface({ input: process.stdin, output: process.stdout });
    const code = await rl.question("\n>>> Digite o código de 6 números que chegou no e-mail e aperte Enter: ");
    rl.close();
    console.log(`(código digitado ${Math.round((Date.now() - t0) / 1000)} s depois do envio)`);
    return code.trim();
  },
}))).value as string;
console.log("pessoa entrou:", did);
if (did === "did:t3n:0ebb6f21ba7240d8d503d3ab1fcaead6da63a4ce") throw new Error("este e-mail é o da conta admin do Acervo; use outro e-mail pro teste");

const r = await pessoa.submitUserInput({ profile: { first_name: "Teste", last_name: "Acervo", country_of_residence: "BR" }, organisationDid: String(estado.orgDid).replace("did:t3n:", "") });
console.log("perfil:", JSON.stringify(r));
await admin.addOrganisationMember(estado.orgDid, did);
console.log("membro da organização Acervo: ok");
const tx = await admin.fundAgent(did, toBaseUnits(1), { note: "teste tenho direito" });
console.log("1 crédito pago pela organização, seq:", tx.seqNo, "| saldo da pessoa:", await saldo(pessoa));
estado.didEmailTeste = did;
writeFileSync(`${pasta}/estado.json`, JSON.stringify(estado, null, 2), { mode: 0o600 });
