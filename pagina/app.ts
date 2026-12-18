// Página "Tenho direito?". Duas camadas:
// 1. Permanente: o motor roda no aparelho e mostra o resultado na hora (nada sai do celular).
// 2. Opcional (chave T3N_LIGADO): o cofre na Terminal 3. A pessoa entra com e-mail, as respostas
//    vão cifradas pro enclave, e o agente do Acervo confere em nome dela, vendo só sim, talvez ou não.
import { avaliar, validar, type Respostas, type Avaliacao } from "../motor/motor";
import regras from "../regras/regras.json";

const cfg = (window as any).TENHO_DIREITO ?? {};
const T3N_LIGADO = cfg.t3n === true;
const BASE = location.origin + (cfg.prefixo ?? "/t3n");

const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;
const el = (tag: string, attrs: Record<string, string> = {}, ...filhos: (Node | string)[]) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  for (const f of filhos) e.append(f);
  return e;
};
const ROTULO: Record<string, string> = { sim: "Tem direito", talvez: "Talvez", nao: "Pelas regras, não" };

// ---------- 1. Perguntas, montadas do arquivo de regras ----------
const form = $<HTMLFormElement>("#perguntas");
(regras as any).perguntas.forEach((p: any, i: number) => {
  const id = `p-${p.id}`;
  const bloco = el("fieldset", { class: "pergunta" });
  bloco.append(el("legend", {}, el("span", { class: "num" }, String(i + 1)), p.texto));
  if (p.ajuda) bloco.append(el("p", { class: "ajuda" }, p.ajuda));
  if (p.tipo === "dinheiro") {
    const w = el("div", { class: "dinheiro" }, el("span", {}, "R$"), el("input", { id, name: p.id, inputmode: "decimal", autocomplete: "off", placeholder: "0,00", required: "" }));
    bloco.append(w);
  } else if (p.tipo === "inteiro") {
    bloco.append(el("input", { id, name: p.id, type: "number", inputmode: "numeric", min: String(p.min), max: String(p.max), required: "" }));
  } else {
    const opcoes: [string, string][] = p.tipo === "sim_nao" ? [["true", "Sim"], ["false", "Não"]] : (p.opcoes as string[]).map((o) => [o, ({ sim: "Sim", nao: "Não", nao_sei: "Não sei" } as any)[o] ?? o]);
    const grupo = el("div", { class: "opcoes" });
    for (const [v, t] of opcoes) grupo.append(el("label", {}, el("input", { type: "radio", name: p.id, value: v, required: "" }), el("span", {}, t)));
    bloco.append(grupo);
  }
  form.insertBefore(bloco, $("#ver"));
});

const centavos = (s: string) => {
  const limpo = s.replace(/[^\d,.]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".");
  const n = Number(limpo);
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
};

const lerRespostas = (): Respostas => {
  const f = new FormData(form);
  return {
    renda_casa_centavos: centavos(String(f.get("renda_casa_centavos") ?? "")),
    pessoas: Number(f.get("pessoas")),
    idade: Number(f.get("idade")),
    deficiencia: f.get("deficiencia") === "true",
    cadunico: String(f.get("cadunico")) as Respostas["cadunico"],
    bpc_na_casa: f.get("bpc_na_casa") === "true",
  };
};

const mostrar = (lista: Avaliacao[] | any[], alvo: HTMLElement) => {
  alvo.replaceChildren();
  for (const a of lista) {
    const card = el("article", { class: `card ${a.resultado}` });
    card.append(el("span", { class: "selo" }, ROTULO[a.resultado] ?? a.resultado));
    card.append(el("h3", {}, a.nome));
    const ul = el("ul");
    for (const m of a.motivos) ul.append(el("li", {}, m));
    card.append(ul);
    const rodape = el("p", { class: "links" });
    rodape.append(el("a", { href: a.guia }, "Ler o guia com o passo a passo"));
    if (a.fonte?.url) rodape.append(el("a", { href: a.fonte.url, rel: "noopener", target: "_blank" }, `Fonte: ${a.fonte.nome}`));
    card.append(rodape);
    alvo.append(card);
  }
};

let respostas: Respostas | null = null;
form.addEventListener("submit", (ev) => {
  ev.preventDefault();
  const r = lerRespostas();
  const erro = validar(r);
  const aviso = $("#erro");
  if (erro) { aviso.textContent = "Confira as respostas: algum número ficou fora do esperado."; aviso.hidden = false; return; }
  aviso.hidden = true;
  respostas = r;
  mostrar(avaliar(regras as any, r), $("#cards"));
  $("#resultado").hidden = false;
  $("#cofre").hidden = !T3N_LIGADO;
  $("#resultado").scrollIntoView({ behavior: "smooth", block: "start" });
});

// ---------- 2. Cofre na Terminal 3 (opcional) ----------
type Passo = "email" | "codigo" | "nome" | "preparando" | "pronto";
const passos: Passo[] = ["email", "codigo", "nome", "preparando", "pronto"];
const irPara = (p: Passo) => { for (const x of passos) $(`#passo-${x}`).hidden = x !== p; };
const status = (t: string, erro = false) => { const s = $("#cofre-status"); s.textContent = t; s.classList.toggle("erro", erro); };

let cliente: any = null;
let did = "";
let entregarCodigo: ((c: string) => void) | null = null;

async function sdk() {
  const m = await import("@terminal3/t3n-sdk");
  m.setEnvironment("testnet");
  return m;
}

$("#form-email").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const email = ($("#email") as HTMLInputElement).value.trim();
  if (!email) return;
  status("Abrindo uma conexão segura com o cofre...");
  try {
    const m = await sdk();
    const [wasmComponent, trustAnchor] = await Promise.all([m.loadWasmComponent(), m.resolveTrustAnchor("testnet", { baseUrl: BASE })]);
    cliente = new m.T3nClient({ baseUrl: BASE, trustAnchor, wasmComponent });
    await cliente.handshake();
    const r = await cliente.authenticate(m.createEmailOtpAuthInput({
      email,
      getOtpCode: () => new Promise<string>((ok) => {
        entregarCodigo = ok;
        irPara("codigo");
        status("Mandamos o código. Ele chega em inglês e vale só 1 minuto.");
        ($("#codigo") as HTMLInputElement).focus();
      }),
    }));
    did = String(r.value ?? r);
    irPara("nome");
    status("E-mail confirmado.");
  } catch (e) {
    irPara("email");
    status(/expired/i.test(String(e)) ? "O código venceu (vale 1 minuto). Peça outro." : "Não deu pra entrar agora. Tente de novo em instantes.", true);
  }
});

$("#form-codigo").addEventListener("submit", (ev) => {
  ev.preventDefault();
  const c = ($("#codigo") as HTMLInputElement).value.replace(/\D/g, "");
  if (c.length !== 6 || !entregarCodigo) return;
  status("Conferindo o código...");
  entregarCodigo(c);
  entregarCodigo = null;
});

const saldo = async () => Number((await cliente.getBalance()).available ?? 0);
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

$("#form-nome").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const nome = ($("#nome") as HTMLInputElement).value.trim();
  const sobrenome = ($("#sobrenome") as HTMLInputElement).value.trim();
  if (!nome || !sobrenome || !respostas) return;
  try {
    status("Criando o seu cofre...");
    await cliente.submitUserInput({ profile: { first_name: nome, last_name: sobrenome, country_of_residence: "BR" }, organisationDid: String(cfg.orgDid).replace("did:t3n:", "") });
    irPara("preparando");
    status("Preparando o seu cofre. Leva de 30 segundos a 2 minutos, pode deixar a página aberta.");
    await fetch("/api/tenho-direito/acordar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ did }) }).catch(() => {});
    const t0 = Date.now();
    while ((await saldo()) <= 0) {
      if (Date.now() - t0 > 5 * 60_000) throw new Error("demorou");
      await esperar(6000);
    }
    status("Guardando as respostas no cofre...");
    const m = await sdk();
    const versao = await m.getContractVersion(BASE, cfg.contrato);
    const chamar = (function_name: string, input: unknown) => cliente.executeAndDecode({ contract_id: cfg.contrato, contract_version: versao, function_name, input });
    await chamar("guardar", respostas);
    status("Liberando o agente do Acervo pra conferir (só sim, talvez ou não)...");
    await cliente.updateMemberDelegation(m.fanOutGrant({ grantee: cfg.agenteDid, contract_id: cfg.contrato, scopes: [], allowed_hosts: [] }, ["conferir"]));
    const r = await fetch("/api/tenho-direito/explicar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ did }) }).then((x) => x.json());
    if (!r.ok) throw new Error(r.erro);
    const lista = r.resultados.map((x: any) => ({ ...x, fonte: x.fonte }));
    mostrar(lista, $("#cards-agente"));
    irPara("pronto");
    status("Pronto. O agente conferiu sem ver nenhuma resposta sua.");
  } catch {
    status("Algo falhou no cofre. O resultado lá em cima continua valendo. Tente de novo mais tarde.", true);
  }
});

$("#esquecer").addEventListener("click", async () => {
  try {
    const m = await sdk();
    const versao = await m.getContractVersion(BASE, cfg.contrato);
    await cliente.executeAndDecode({ contract_id: cfg.contrato, contract_version: versao, function_name: "esquecer", input: {} });
    $("#cards-agente").replaceChildren();
    status("Apagado. O cofre não tem mais nenhuma resposta sua.");
  } catch { status("Não consegui apagar agora. Tente de novo.", true); }
});
