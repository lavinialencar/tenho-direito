// Cofre do "Tenho direito?" na Terminal 3, como módulo que a página do Acervo carrega sob demanda
// (site/src/components/CofreDireito.astro). O Acervo só sabe chamar iniciar(); tudo o que fala com a
// Terminal 3 mora aqui, neste repositório, e sai do site apagando a pasta public/tenho-direito/cofre/.
//
// Caminho da pessoa: e-mail e código (OTP) -> nome e sobrenome (perfil da Terminal 3) -> o porteiro dá o
// crédito -> guardar o resultado no contrato -> liberar o agente só pra "conferir" -> o agente lê o resultado.
// A volta (21/12/2026): o mesmo e-mail cai na mesma conta. Depois do código, a pessoa mesma chama "conferir";
// se tem resultado guardado, ele aparece na hora, sem nome nem espera. "Ver o resultado guardado", no alto da
// página, abre só essa volta (modo "ver"), sem precisar responder as 6 perguntas.
// As respostas das 6 perguntas nunca chegam aqui: a página só entrega o resultado (sim, talvez ou não por benefício).
import {
  T3nClient, setEnvironment, loadWasmComponent, resolveTrustAnchor, createEmailOtpAuthInput,
  getContractVersion, fanOutGrant,
} from "@terminal3/t3n-sdk";

type Config = {
  prefixo: string; orgDid: string; agenteDid: string; contrato: string;
  resultado: () => { regras_versao: string; resultados: Array<{ id: string; resultado: string } & Record<string, unknown>> } | null;
  mostrar: (lista: unknown[], alvo: HTMLElement) => void;
  // "guardar": veio do resultado e quer guardar; "ver": veio do link do alto e só quer ver o que guardou
  modo?: () => "guardar" | "ver";
  // a página desenha a espera: cada etapa real do cofre avisa quando começa, termina ou falha (1 a 5)
  etapa?: (n: number, estado: "agora" | "feito" | "erro") => void;
  // o código vale 1 minuto (regra do servidor da Terminal 3, o SDK não deixa mudar): a página mostra o relógio
  codigo?: (fase: "enviado" | "venceu" | "errado") => void;
};

export function iniciar(cfg: Config) {
  setEnvironment("testnet");
  const BASE = location.origin + cfg.prefixo;
  const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  const etapas = ["cf-email", "cf-codigo", "cf-nome", "cf-preparando", "cf-pronto"];
  const irPara = (...ids: string[]) => { for (const e of etapas) $(e).hidden = !ids.includes(e); };
  const etapa = (n: number, estado: "agora" | "feito" | "erro") => cfg.etapa?.(n, estado);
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
    status("Mandando o código...");
    let pediuCodigo = false;
    try {
      const [wasmComponent, trustAnchor] = await Promise.all([loadWasmComponent(), resolveTrustAnchor("testnet", { baseUrl: BASE })]);
      cliente = new T3nClient({ baseUrl: BASE, trustAnchor, wasmComponent });
      await cliente.handshake();
      const r: any = await cliente.authenticate(createEmailOtpAuthInput({
        email,
        getOtpCode: () => new Promise<string>((ok) => {
          entregarCodigo = ok;
          pediuCodigo = true;
          const campo = $<HTMLInputElement>("cf-codigo-c");
          campo.value = "";
          irPara("cf-codigo");
          status("");
          cfg.codigo?.("enviado");
          campo.focus();
        }),
      }));
      did = String(r?.value ?? r);
      // a volta: se esse e-mail já guardou um resultado, ele aparece agora (quem é novo ainda não tem crédito e cai aqui)
      status("Procurando o que ficou guardado...");
      let guardado: Array<{ id: string; resultado: string }> = [];
      try { guardado = ((await chamar("conferir", {})) as { resultados?: typeof guardado }).resultados ?? []; } catch { /* nada guardado */ }
      if (guardado.length) { mostrarGuardado(guardado); return; }
      if (cfg.modo?.() === "ver") {
        irPara("cf-email");
        status("Esse e-mail não tem resultado guardado. Responda as 6 perguntas e guarde no fim.", true);
        return;
      }
      irPara("cf-nome");
      status("E-mail confirmado.");
      $<HTMLInputElement>("cf-nome-c").focus();
    } catch (e) {
      // depois que o código saiu, a pessoa fica na tela do código e pede outro sem digitar o e-mail de novo
      if (pediuCodigo) {
        irPara("cf-codigo");
        const venceu = /expired/i.test(String(e));
        cfg.codigo?.(venceu ? "venceu" : "errado");
        status(venceu ? "O código venceu. Peça outro: ele vai pro mesmo e-mail." : "Esse código não passou. Peça outro: ele vai pro mesmo e-mail.", true);
      } else {
        irPara("cf-email");
        status("Não deu pra entrar agora. Tente de novo em instantes.", true);
      }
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
    const resultado = cfg.resultado();
    if (!nome || !sobrenome || !resultado || !cliente) return;
    let n = 2;
    try {
      // a espera mostra o trabalho de verdade, etapa por etapa (a 1, e-mail confirmado, já está feita)
      irPara("cf-preparando");
      status("");
      etapa(1, "feito"); etapa(2, "agora");
      await cliente.submitUserInput({ profile: { first_name: nome, last_name: sobrenome, country_of_residence: "BR" }, organisationDid: cfg.orgDid.replace("did:t3n:", "") } as any);
      etapa(2, "feito"); etapa(n = 3, "agora");
      // acorda o porteiro (GitHub Actions), que põe a pessoa na organização do Acervo e dá o crédito
      await fetch("/api/tenho-direito/acordar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ did }) }).catch(() => {});
      const t0 = Date.now();
      // com o porteiro acordado, o crédito chega em 30 s a 2 min; sem ele, o relógio do porteiro (a cada 10 min, e o
      // GitHub atrasa) resolve sozinho. Depois de 2 min, a página avisa; desiste só depois de 20.
      let avisou = false;
      while (Number((await cliente.getBalance() as any).available ?? 0) <= 0) {
        const passou = Date.now() - t0;
        if (passou > 20 * 60_000) throw new Error("demorou");
        if (!avisou && passou > 2 * 60_000) { avisou = true; status("Está demorando mais que o normal, até uns 15 minutos. Pode deixar a página aberta: termina sozinho."); }
        await esperar(6000);
      }
      status("");
      etapa(3, "feito"); etapa(n = 4, "agora");
      // só o veredito de cada benefício; o contrato recusa qualquer outro campo
      await chamar("guardar", { regras_versao: resultado.regras_versao, resultados: resultado.resultados.map(({ id, resultado: v }) => ({ id, resultado: v })) });
      etapa(4, "feito"); etapa(n = 5, "agora");
      await cliente.updateMemberDelegation(fanOutGrant({ grantee: cfg.agenteDid, contract_id: cfg.contrato, scopes: [], allowed_hosts: [] } as any, ["conferir"]) as any);
      const r = await fetch("/api/tenho-direito/explicar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ did }) }).then((x) => x.json());
      if (!r.ok) throw new Error(r.erro);
      etapa(5, "feito");
      // o cartão leva o nome e a lei do benefício (da página) e o veredito que o agente leu no cofre
      const lidos = (r.resultados as Array<{ id: string; resultado: string }>).map((v) => ({ ...(resultado.resultados.find((x) => x.id === v.id) ?? {}), id: v.id, resultado: v.resultado, motivos: [] }));
      cfg.mostrar(lidos, $("cf-lista"));
      irPara("cf-preparando", "cf-pronto");
      $("cf-trocar").hidden = true;
      status("Pronto, o resultado está guardado. Pra ver de novo, volte nesta página, toque em \"Ver o resultado guardado\" e entre com o mesmo e-mail.");
    } catch {
      etapa(n, "erro");
      irPara("cf-preparando", "cf-nome");
      status("Não deu pra guardar agora. O resultado lá em cima continua valendo. Tente de novo mais tarde.", true);
    }
  });

  // o que ficou guardado, lido pela própria pessoa. Se ela acabou de ver um resultado diferente, dá pra trocar.
  function mostrarGuardado(lista: Array<{ id: string; resultado: string }>) {
    cfg.mostrar(lista.map((v) => ({ id: v.id, resultado: v.resultado, motivos: [] })), $("cf-lista"));
    irPara("cf-pronto");
    const agora = cfg.resultado();
    const outro = !!agora && agora.resultados.some((a) => lista.find((v) => v.id === a.id)?.resultado !== a.resultado);
    $("cf-trocar").hidden = !outro;
    status(outro ? "Esse é o resultado que ficou guardado. O de agora, lá em cima, deu diferente." : "Esse é o resultado que ficou guardado nesse e-mail.");
  }

  $("cf-trocar").addEventListener("click", async () => {
    const agora = cfg.resultado();
    if (!agora) return;
    status("Guardando o resultado de agora...");
    try {
      await chamar("guardar", { regras_versao: agora.regras_versao, resultados: agora.resultados.map(({ id, resultado: v }) => ({ id, resultado: v })) });
      cfg.mostrar(agora.resultados.map((a) => ({ ...a, motivos: [] })), $("cf-lista"));
      $("cf-trocar").hidden = true;
      status("Trocado. Agora fica guardado o resultado de agora.");
    } catch { status("Não consegui trocar agora. Tente de novo.", true); }
  });

  $("cf-esquecer").addEventListener("click", async () => {
    try {
      await chamar("esquecer", {});
      $("cf-lista").replaceChildren();
      $("cf-trocar").hidden = true;
      status("Apagado. Não ficou nada guardado.");
    } catch { status("Não consegui apagar agora. Tente de novo.", true); }
  });

  return { enviarEmail };
}
