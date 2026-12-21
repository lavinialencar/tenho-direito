// Rodada completa com uma pessoa de verdade (e-mail com código):
// perfil, entrada na organização, crédito, guardar e conferir pagos por ela,
// concessão ao agente e conferir feito pelo agente. Prova quem é cobrado e o que aparece no registro.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import {
  T3nClient, setEnvironment, loadWasmComponent, resolveTrustAnchor, eth_get_address, metamask_sign,
  createEthAuthInput, createEmailOtpAuthInput, toBaseUnits, getNodeUrl, getContractVersion, fanOutGrant, invoke, type BoundGrant,
} from "@terminal3/t3n-sdk";

const pasta = `${homedir()}/.config/terminal3`;
const estado = JSON.parse(readFileSync(`${pasta}/estado.json`, "utf8"));
const email = process.argv[2];
if (!email) throw new Error("passe o e-mail");
setEnvironment("testnet");
const wasmComponent = await loadWasmComponent();
const trustAnchor = await resolveTrustAnchor("testnet");
const cred = async (c: T3nClient) => Number((await c.getBalance() as any).available) / 1e6;
const linhas: string[] = [];
const anota = (s: string) => { linhas.push(s); console.log(s); };

const chave = readFileSync(`${pasta}/api-key`, "utf8").trim();
const addr = eth_get_address(chave);
const admin = new T3nClient({ trustAnchor, wasmComponent, handlers: { EthSign: metamask_sign(addr, undefined, chave) } });
await admin.handshake();
const adminDid = String((await admin.authenticate(createEthAuthInput(addr))).value);
const contrato = `z:${adminDid.slice(8)}:tenho-direito`;
const versao = await getContractVersion(getNodeUrl(), contrato);

const pessoa = new T3nClient({ trustAnchor, wasmComponent });
await pessoa.handshake();
console.log("pedindo código por e-mail...");
const did = String((await pessoa.authenticate(createEmailOtpAuthInput({
  email,
  getOtpCode: async () => {
    const t0 = Date.now();
    const rl = (await import("node:readline/promises")).createInterface({ input: process.stdin, output: process.stdout });
    const code = await rl.question("\n>>> Digite o código de 6 números que chegou no e-mail e aperte Enter: ");
    rl.close();
    anota(`código digitado ${Math.round((Date.now() - t0) / 1000)} s depois do envio`);
    return code.trim();
  },
}))).value);
if (did === adminDid) throw new Error("este e-mail é o da conta admin; use outro");
anota(`pessoa: ${did.slice(0, 20)}…`);

await pessoa.submitUserInput({ profile: { first_name: "Teste", last_name: "Rodada", country_of_residence: "BR" }, organisationDid: String(estado.orgDid).replace("did:t3n:", "") });
await admin.addOrganisationMember(estado.orgDid, did);
const a0 = await cred(admin);
await admin.fundAgent(did, toBaseUnits(400), { note: "tenho direito: cofre da pessoa" } as never);
anota(`perfil, membro e 400 créditos: ok (admin pagou ${(a0 - await cred(admin)).toFixed(3)})`);

const chamar = (f: string, input: unknown) => pessoa.executeAndDecode({ contract_id: contrato, contract_version: versao, function_name: f, input });
const p0 = await cred(pessoa); const ad0 = await cred(admin);
const g = await chamar("guardar", { regras_versao: "2026-12-18", resultados: [{ id: "cadunico", resultado: "sim" }, { id: "bolsa_familia", resultado: "sim" }, { id: "bpc", resultado: "nao" }, { id: "tarifa_social", resultado: "sim" }, { id: "isencao_cde", resultado: "nao" }] }) as any;
const p1 = await cred(pessoa); const ad1 = await cred(admin);
anota(`guardar pela pessoa: pessoa pagou ${(p0 - p1).toFixed(3)}, admin mexeu ${(ad0 - ad1).toFixed(3)} | ${g.resultados.map((x: any) => `${x.id}=${x.resultado}`).join(" ")}`);
await chamar("conferir", {});
const p2 = await cred(pessoa);
anota(`conferir pela pessoa: ${(p1 - p2).toFixed(3)}`);
await pessoa.updateMemberDelegation(fanOutGrant<BoundGrant>({ grantee: estado.agenteDid, contract_id: contrato, scopes: [], allowed_hosts: [] }, ["conferir"]));
const p3 = await cred(pessoa);
anota(`concessão ao agente pela pessoa: ${(p2 - p3).toFixed(3)}`);
const r = await invoke({ baseUrl: getNodeUrl(), apiKey: readFileSync(`${pasta}/agente-key`, "utf8").trim(), request: { contract_id: contrato, contract_version: versao, function_name: "conferir", pii_did: did, input: {} } }) as any;
const p4 = await cred(pessoa);
anota(`agente conferiu (${(r.resultados ?? []).length} benefícios); saldo da pessoa mexeu ${(p3 - p4).toFixed(3)} (esperado 0)`);

const log = await admin.getActivityLog({ limit: 50, did } as never) as any;
const tipos: Record<string, number> = {};
for (const e of log.entries ?? []) { const k = `${e.caller_type} ${e.function}`; tipos[k] = (tipos[k] ?? 0) + 1; }
anota(`registro do admin filtrado pela pessoa: ${JSON.stringify(tipos)}`);
