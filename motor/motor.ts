// Motor do "Tenho direito?": lê regras.json e devolve sim, talvez ou não por benefício.
// Roda no aparelho da pessoa. O contrato do cofre (contrato/src/logic.rs) faz a mesma conta
// com o mesmo arquivo, e os dois passam pelos mesmos casos (regras/casos.json).
// Dinheiro sempre em centavos inteiros: nenhuma conta com fração.

export type Respostas = {
  renda_casa_centavos: number;
  pessoas: number;
  idade: number;
  deficiencia: boolean;
  cadunico: "sim" | "nao" | "nao_sei";
  bpc_na_casa: boolean;
};

export type Resultado = "sim" | "talvez" | "nao";

export type Avaliacao = {
  id: string;
  nome: string;
  resultado: Resultado;
  motivos: string[];
  guia: string;
  fonte: { nome: string; url: string; consultadoEm: string };
};

type Folha = {
  campo: string;
  op: "==" | "<=" | ">=" | "<" | ">";
  valor?: string | number | boolean;
  centavos?: number;
  sm_milesimos?: number;
  falha?: string;
  texto?: string;
};
type Cond = Folha | { qualquer: Cond[]; falha?: string; texto?: string } | { todos: Cond[]; falha?: string; texto?: string };

export type Regras = {
  versao: string;
  salario_minimo: { centavos: number };
  beneficios: Array<{
    id: string;
    nome: string;
    guia: string;
    fonte: Avaliacao["fonte"];
    requisitos: Cond[];
    pendencias: Cond[];
    talvez_se: Cond[];
    sim: string;
  }>;
};

export function validar(r: Respostas): string | null {
  const inteiro = (n: unknown, min: number, max: number) => Number.isInteger(n) && (n as number) >= min && (n as number) <= max;
  if (!inteiro(r.renda_casa_centavos, 0, 100_000_000_00)) return "renda inválida";
  if (!inteiro(r.pessoas, 1, 30)) return "número de pessoas inválido";
  if (!inteiro(r.idade, 0, 120)) return "idade inválida";
  if (typeof r.deficiencia !== "boolean" || typeof r.bpc_na_casa !== "boolean") return "resposta sim/não inválida";
  if (!["sim", "nao", "nao_sei"].includes(r.cadunico)) return "resposta do Cadastro Único inválida";
  return null;
}

function comparar(a: number, op: Folha["op"], b: number): boolean {
  switch (op) {
    case "==": return a === b;
    case "<=": return a <= b;
    case ">=": return a >= b;
    case "<": return a < b;
    case ">": return a > b;
  }
}

function testar(c: Cond, r: Respostas, sm: number): boolean {
  if ("qualquer" in c) return c.qualquer.some((x) => testar(x, r, sm));
  if ("todos" in c) return c.todos.every((x) => testar(x, r, sm));
  if (c.campo === "renda_por_pessoa") {
    // renda_casa / pessoas  OP  limite   ==>   renda_casa  OP  limite * pessoas (sem divisão)
    const limite = c.centavos ?? Math.floor((sm * (c.sm_milesimos as number)) / 1000);
    return comparar(r.renda_casa_centavos, c.op, limite * r.pessoas);
  }
  const v = (r as Record<string, unknown>)[c.campo];
  if (c.op === "==") return v === c.valor;
  return comparar(v as number, c.op, c.valor as number);
}

const texto = (c: Cond) => (c as { falha?: string; texto?: string }).falha ?? (c as { texto?: string }).texto ?? "";

export function avaliar(regras: Regras, r: Respostas): Avaliacao[] {
  const erro = validar(r);
  if (erro) throw new Error(erro);
  const sm = regras.salario_minimo.centavos;
  return regras.beneficios.map((b) => {
    const base = { id: b.id, nome: b.nome, guia: b.guia, fonte: b.fonte };
    const falhas = b.requisitos.filter((c) => !testar(c, r, sm));
    const pendentes = b.pendencias.filter((c) => !testar(c, r, sm));
    if (falhas.length === 0) {
      if (pendentes.length) return { ...base, resultado: "talvez" as const, motivos: pendentes.map(texto) };
      return { ...base, resultado: "sim" as const, motivos: [b.sim] };
    }
    const talvez = b.talvez_se.filter((c) => testar(c, r, sm));
    if (talvez.length) return { ...base, resultado: "talvez" as const, motivos: [...talvez.map(texto), ...pendentes.map(texto)] };
    return { ...base, resultado: "nao" as const, motivos: falhas.map(texto) };
  });
}
