// Cofre do "Tenho direito?" na Terminal 3, como módulo que a página do Acervo carrega sob demanda
// (site/src/components/CofreDireito.astro). O Acervo só sabe chamar iniciar(); tudo o que fala com a
// Terminal 3 mora aqui, neste repositório, e sai do site apagando a pasta public/tenho-direito/cofre/.
//
// Caminho da pessoa: e-mail e código (OTP) -> nome e sobrenome (perfil da Terminal 3) -> o porteiro dá o
// crédito -> guardar as respostas no contrato -> liberar o agente só pra "conferir" -> o agente confere.
import {
  T3nClient, setEnvironment, loadWasmComponent, resolveTrustAnchor, createEmailOtpAuthInput,
  getContractVersion, fanOutGrant,
} from "@terminal3/t3n-sdk";

type Config = {
  prefixo: string; orgDid: string; agenteDid: string; contrato: string;
  respostas: () => unknown;
  mostrar: (lista: unknown[], alvo: HTMLElement) => void;
};

export function iniciar(cfg: Config) {
  setEnvironment("testnet");
  const BASE = location.origin + cfg.prefixo;
  const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  const etapas = ["cf-email", "cf-codigo", "cf-nome", "cf-preparando", "cf-pronto"];
  const irPara = (id: string) => { for (const e of etapas) $(e).hidden = e !== id; };
  const status = (t: string, erro = false) => { const s = $("cf-status"); s.textContent = t; s.classList.toggle("erro", erro); };

  let cliente: T3nClient | null = null;
  let did = "";
  let entregarCodigo: ((c: string) => void) | null = null;
  const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const chamar = async (function_name: string, input: unknown) => {
    const versao = await getContractVersion(BASE, cfg.contrato);
    return cliente!.executeAndDecode({ contract_id: cfg.contrato, contract_version: versao, function_name, input });
  };

  async function enviarEmail(email: string) {
    status("Abrindo uma conexão segura com o cofre...");
    try {
      const [wasmComponent, trustAnchor] = await Promise.all([loadWasmComponent(), resolveTrustAnchor("testnet", { baseUrl: BASE })]);
      cliente = new T3nClient({ baseUrl: BASE, trustAnchor, wasmComponent });
      await cliente.handshake();
      const r: any = await cliente.authenticate(createEmailOtpAuthInput({
        email,
        getOtpCode: () => new Promise<string>((ok) => {
          entregarCodigo = ok;
          irPara("cf-codigo");
          status("Mandamos o código. Ele chega em inglês e vale só 1 minuto.");
          $<HTMLInputElement>("cf-codigo-c").focus();
        }),
      }));
      did = String(r?.value ?? r);
      irPara("cf-nome");
      status("E-mail confirmado.");
      $<HTMLInputElement>("cf-nome-c").focus();
    } catch (e) {
      irPara("cf-email");
      status(/expired/i.test(String(e)) ? "O código venceu (vale 1 minuto). Peça outro." : "Não deu pra entrar agora. Tente de novo em instantes.", true);
    }
  }

  $("cf-codigo").addEventListener("submit", (ev) => {
    ev.preventDefault();
    const c = $<HTMLInputElement>("cf-codigo-c").value.replace(/\D/g, "");
    if (c.length !== 6 || !entregarCodigo) return;
    status("Conferindo o código...");
    entregarCodigo(c);
    entregarCodigo = null;
  });

  $("cf-nome").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const nome = $<HTMLInputElement>("cf-nome-c").value.trim();
    const sobrenome = $<HTMLInputElement>("cf-sobrenome-c").value.trim();
    const respostas = cfg.respostas();
    if (!nome || !sobrenome || !respostas || !cliente) return;
    try {
      status("Criando o seu cofre...");
      await cliente.submitUserInput({ profile: { first_name: nome, last_name: sobrenome, country_of_residence: "BR" }, organisationDid: cfg.orgDid.replace("did:t3n:", "") } as any);
      irPara("cf-preparando");
      status("Preparando o seu cofre. Leva de 30 segundos a 2 minutos, pode deixar a página aberta.");
      // acorda o porteiro (GitHub Actions), que põe a pessoa na organização do Acervo e dá o crédito
      await fetch("/api/tenho-direito/acordar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ did }) }).catch(() => {});
      const t0 = Date.now();
      // com o porteiro acordado, o crédito chega em 30 s a 2 min; sem ele, o relógio do porteiro (a cada 10 min, e o
      // GitHub atrasa) resolve sozinho. Depois de 2 min, a página avisa; desiste só depois de 20.
      let avisou = false;
      while (Number((await cliente.getBalance() as any).available ?? 0) <= 0) {
        const passou = Date.now() - t0;
        if (passou > 20 * 60_000) throw new Error("demorou");
        if (!avisou && passou > 2 * 60_000) { avisou = true; status("Está demorando mais que o normal, até uns 15 minutos. Pode deixar a página aberta: o cofre fica pronto sozinho."); }
        await esperar(6000);
      }
      status("Guardando as respostas no cofre...");
      await chamar("guardar", respostas);
      status("Liberando o agente do Acervo pra conferir (só sim, talvez ou não)...");
      await cliente.updateMemberDelegation(fanOutGrant({ grantee: cfg.agenteDid, contract_id: cfg.contrato, scopes: [], allowed_hosts: [] } as any, ["conferir"]) as any);
      const r = await fetch("/api/tenho-direito/explicar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ did }) }).then((x) => x.json());
      if (!r.ok) throw new Error(r.erro);
      cfg.mostrar(r.resultados, $("cf-lista"));
      irPara("cf-pronto");
      status("Pronto. O agente conferiu sem ver nenhuma resposta sua.");
    } catch {
      irPara("cf-nome");
      status("Algo falhou no cofre. O resultado lá em cima continua valendo. Tente de novo mais tarde.", true);
    }
  });

  $("cf-esquecer").addEventListener("click", async () => {
    try {
      await chamar("esquecer", {});
      $("cf-lista").replaceChildren();
      status("Apagado. O cofre não tem mais nenhuma resposta sua.");
    } catch { status("Não consegui apagar agora. Tente de novo.", true); }
  });

  return { enviarEmail };
}
