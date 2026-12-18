//! Pure logic: parse the household answers and evaluate them against the
//! benefit rules in `regras/regras.json` (the same file the Acervo app uses).
//! Nothing here touches the host, so it all runs under `cargo test`.
//! Money is always whole centavos: no fractions, so this engine and the
//! TypeScript one (`motor/motor.ts`) give identical answers.

use alloc::format;
use alloc::string::{String, ToString};
use alloc::vec::Vec;
use core::fmt;

use serde::{Deserialize, Serialize};
use serde_json::Value;

pub const MAP_TAIL: &str = "respostas";

/// The single source of the rules, compiled into the contract.
pub const REGRAS_JSON: &str = include_str!("../../regras/regras.json");

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Respostas {
    pub renda_casa_centavos: i64,
    pub pessoas: i64,
    pub idade: i64,
    pub deficiencia: bool,
    pub cadunico: String,
    pub bpc_na_casa: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Avaliacao {
    pub id: String,
    pub nome: String,
    pub resultado: &'static str,
    pub motivos: Vec<String>,
    pub guia: String,
    pub fonte: Value,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Erro {
    SemUsuario,
    AgenteNaoPode,
    EntradaInvalida(String),
    SemRespostas,
    RespostasCorrompidas,
    RegrasInvalidas(String),
}

impl fmt::Display for Erro {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::SemUsuario => f.write_str("no calling user: call this contract through an authenticated T3N session"),
            Self::AgenteNaoPode => f.write_str("only the person can do this for themselves; an agent cannot"),
            Self::EntradaInvalida(e) => write!(f, "invalid input: {e}"),
            Self::SemRespostas => f.write_str("no answers saved for this person"),
            Self::RespostasCorrompidas => f.write_str("saved answers could not be read"),
            Self::RegrasInvalidas(e) => write!(f, "invalid rules: {e}"),
        }
    }
}

/// `guardar` / `esquecer`: only the person, never a delegated agent.
pub fn self_only_key(calling_user: Option<&[u8]>, is_delegated: bool) -> Result<Vec<u8>, Erro> {
    let user = calling_user.ok_or(Erro::SemUsuario)?;
    if is_delegated {
        return Err(Erro::AgenteNaoPode);
    }
    Ok(chave(user))
}

/// `conferir`: the person, or an agent they granted. On a delegated call the
/// host sets `calling-user-did` to the person (`pii_did`).
pub fn subject_key(calling_user: Option<&[u8]>) -> Result<Vec<u8>, Erro> {
    calling_user.map(chave).ok_or(Erro::SemUsuario)
}

pub fn chave(did: &[u8]) -> Vec<u8> {
    hex::encode(did).into_bytes()
}

pub fn validar(r: &Respostas) -> Result<(), Erro> {
    let bad = |why: &str| Err(Erro::EntradaInvalida(why.to_string()));
    if !(0..=10_000_000_000).contains(&r.renda_casa_centavos) {
        return bad("renda_casa_centavos out of range");
    }
    if !(1..=30).contains(&r.pessoas) {
        return bad("pessoas must be 1..=30");
    }
    if !(0..=120).contains(&r.idade) {
        return bad("idade must be 0..=120");
    }
    if !matches!(r.cadunico.as_str(), "sim" | "nao" | "nao_sei") {
        return bad("cadunico must be sim, nao or nao_sei");
    }
    Ok(())
}

pub fn parse_respostas(bytes: &[u8]) -> Result<Respostas, Erro> {
    // serde's message can quote the offending value, so it is not passed on.
    let r: Respostas = serde_json::from_slice(bytes)
        .map_err(|e| Erro::EntradaInvalida(format!("not a set of answers (line {}, column {})", e.line(), e.column())))?;
    validar(&r)?;
    Ok(r)
}

pub fn regras() -> Result<Value, Erro> {
    serde_json::from_str(REGRAS_JSON).map_err(|_| Erro::RegrasInvalidas("regras.json does not parse".to_string()))
}

fn comparar(a: i64, op: &str, b: i64) -> Result<bool, Erro> {
    Ok(match op {
        "==" => a == b,
        "<=" => a <= b,
        ">=" => a >= b,
        "<" => a < b,
        ">" => a > b,
        _ => return Err(Erro::RegrasInvalidas(format!("unknown op {op}"))),
    })
}

fn testar(c: &Value, r: &Respostas, sm: i64) -> Result<bool, Erro> {
    if let Some(lista) = c.get("qualquer").and_then(Value::as_array) {
        for x in lista {
            if testar(x, r, sm)? {
                return Ok(true);
            }
        }
        return Ok(false);
    }
    if let Some(lista) = c.get("todos").and_then(Value::as_array) {
        for x in lista {
            if !testar(x, r, sm)? {
                return Ok(false);
            }
        }
        return Ok(true);
    }
    let campo = c.get("campo").and_then(Value::as_str).ok_or_else(|| Erro::RegrasInvalidas("condition without campo".to_string()))?;
    let op = c.get("op").and_then(Value::as_str).ok_or_else(|| Erro::RegrasInvalidas("condition without op".to_string()))?;
    if campo == "renda_por_pessoa" {
        // renda_casa / pessoas  OP  limite   ==>   renda_casa  OP  limite * pessoas (no division)
        let limite = match c.get("centavos").and_then(Value::as_i64) {
            Some(v) => v,
            None => {
                let mil = c.get("sm_milesimos").and_then(Value::as_i64).ok_or_else(|| Erro::RegrasInvalidas("limit without value".to_string()))?;
                (sm * mil).div_euclid(1000)
            }
        };
        return comparar(r.renda_casa_centavos, op, limite * r.pessoas);
    }
    let valor = c.get("valor").ok_or_else(|| Erro::RegrasInvalidas(format!("{campo} without valor")))?;
    match campo {
        "idade" => comparar(r.idade, op, valor.as_i64().ok_or_else(|| Erro::RegrasInvalidas("idade valor".to_string()))?),
        "pessoas" => comparar(r.pessoas, op, valor.as_i64().ok_or_else(|| Erro::RegrasInvalidas("pessoas valor".to_string()))?),
        "deficiencia" if op == "==" => Ok(valor.as_bool() == Some(r.deficiencia)),
        "bpc_na_casa" if op == "==" => Ok(valor.as_bool() == Some(r.bpc_na_casa)),
        "cadunico" if op == "==" => Ok(valor.as_str() == Some(r.cadunico.as_str())),
        _ => Err(Erro::RegrasInvalidas(format!("unsupported condition on {campo}"))),
    }
}

fn texto(c: &Value) -> String {
    c.get("falha").or_else(|| c.get("texto")).and_then(Value::as_str).unwrap_or("").to_string()
}

fn lista<'a>(b: &'a Value, k: &str) -> &'a [Value] {
    b.get(k).and_then(Value::as_array).map(Vec::as_slice).unwrap_or(&[])
}

fn s(b: &Value, k: &str) -> String {
    b.get(k).and_then(Value::as_str).unwrap_or("").to_string()
}

pub fn avaliar(regras: &Value, r: &Respostas) -> Result<Vec<Avaliacao>, Erro> {
    validar(r)?;
    let sm = regras
        .pointer("/salario_minimo/centavos")
        .and_then(Value::as_i64)
        .ok_or_else(|| Erro::RegrasInvalidas("salario_minimo".to_string()))?;
    let beneficios = regras.get("beneficios").and_then(Value::as_array).ok_or_else(|| Erro::RegrasInvalidas("beneficios".to_string()))?;
    let mut out = Vec::with_capacity(beneficios.len());
    for b in beneficios {
        let mut falhas = Vec::new();
        for c in lista(b, "requisitos") {
            if !testar(c, r, sm)? {
                falhas.push(texto(c));
            }
        }
        let mut pendentes = Vec::new();
        for c in lista(b, "pendencias") {
            if !testar(c, r, sm)? {
                pendentes.push(texto(c));
            }
        }
        let (resultado, motivos) = if falhas.is_empty() {
            if pendentes.is_empty() {
                ("sim", alloc::vec![s(b, "sim")])
            } else {
                ("talvez", pendentes)
            }
        } else {
            let mut talvez = Vec::new();
            for c in lista(b, "talvez_se") {
                if testar(c, r, sm)? {
                    talvez.push(texto(c));
                }
            }
            if talvez.is_empty() {
                ("nao", falhas)
            } else {
                talvez.extend(pendentes);
                ("talvez", talvez)
            }
        };
        out.push(Avaliacao {
            id: s(b, "id"),
            nome: s(b, "nome"),
            resultado,
            motivos,
            guia: s(b, "guia"),
            fonte: b.get("fonte").cloned().unwrap_or(Value::Null),
        });
    }
    Ok(out)
}
