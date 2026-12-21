//! Pure logic: validate the result the person's phone computed and decide who
//! may store, read or delete it. The contract never sees an answer: the six
//! questions are evaluated on the device (`motor/motor.ts`), and only the
//! verdict per benefit (sim / talvez / nao) comes here.
//! Nothing here touches the host, so it all runs under `cargo test`.

use alloc::format;
use alloc::string::{String, ToString};
use alloc::vec::Vec;
use core::fmt;

use serde::{Deserialize, Serialize};
use serde_json::Value;

/// Map that holds the result per person.
pub const MAP_TAIL: &str = "resultados";
/// Map where version 0.1.0 kept the answers. `esquecer` also clears it.
pub const MAP_ANTIGO: &str = "respostas";

/// The rules file, compiled in only to know the benefit ids and the version.
pub const REGRAS_JSON: &str = include_str!("../../regras/regras.json");

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Veredito {
    pub id: String,
    pub resultado: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Resultado {
    pub regras_versao: String,
    pub resultados: Vec<Veredito>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Erro {
    SemUsuario,
    AgenteNaoPode,
    EntradaInvalida(String),
    SemResultado,
    ResultadoCorrompido,
    RegrasInvalidas(String),
}

impl fmt::Display for Erro {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::SemUsuario => f.write_str("no calling user: call this contract through an authenticated T3N session"),
            Self::AgenteNaoPode => f.write_str("only the person can do this for themselves; an agent cannot"),
            Self::EntradaInvalida(e) => write!(f, "invalid input: {e}"),
            Self::SemResultado => f.write_str("no result saved for this person"),
            Self::ResultadoCorrompido => f.write_str("saved result could not be read"),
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

pub fn regras() -> Result<Value, Erro> {
    serde_json::from_str(REGRAS_JSON).map_err(|_| Erro::RegrasInvalidas("regras.json does not parse".to_string()))
}

/// The benefit ids, in the order of the rules file.
pub fn ids(regras: &Value) -> Result<Vec<String>, Erro> {
    let lista = regras.get("beneficios").and_then(Value::as_array).ok_or_else(|| Erro::RegrasInvalidas("beneficios".to_string()))?;
    lista
        .iter()
        .map(|b| b.get("id").and_then(Value::as_str).map(str::to_string).ok_or_else(|| Erro::RegrasInvalidas("benefit without id".to_string())))
        .collect()
}

/// Exactly one verdict per known benefit, each sim / talvez / nao, and a short
/// rules version. Anything else (an answer field, an unknown benefit, free
/// text) is refused, so the map can only ever hold verdicts.
pub fn validar(regras: &Value, r: &Resultado) -> Result<(), Erro> {
    let bad = |why: &str| Err(Erro::EntradaInvalida(why.to_string()));
    let v = &r.regras_versao;
    if v.is_empty() || v.len() > 16 || !v.bytes().all(|c| c.is_ascii_digit() || c == b'-') {
        return bad("regras_versao must look like 2026-12-18");
    }
    let conhecidos = ids(regras)?;
    if r.resultados.len() != conhecidos.len() {
        return bad("one verdict per benefit");
    }
    for id in &conhecidos {
        let n = r.resultados.iter().filter(|x| &x.id == id).count();
        if n != 1 {
            return bad("one verdict per benefit");
        }
    }
    for x in &r.resultados {
        if !matches!(x.resultado.as_str(), "sim" | "talvez" | "nao") {
            return bad("resultado must be sim, talvez or nao");
        }
    }
    Ok(())
}

pub fn parse_resultado(regras: &Value, bytes: &[u8]) -> Result<Resultado, Erro> {
    // serde's message can quote the offending value, so it is not passed on.
    let r: Resultado = serde_json::from_slice(bytes)
        .map_err(|e| Erro::EntradaInvalida(format!("not a result (line {}, column {})", e.line(), e.column())))?;
    validar(regras, &r)?;
    Ok(r)
}

/// Counts for the activity-log labels: never which benefit, only how many.
pub fn contagem(r: &Resultado, valor: &str) -> String {
    r.resultados.iter().filter(|x| x.resultado == valor).count().to_string()
}
