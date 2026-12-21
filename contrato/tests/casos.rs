//! The contract only ever holds a verdict per benefit. These tests prove it
//! refuses answers, refuses agents writing or deleting, and keeps no value
//! from the six questions.

use tenho_direito::logic::{self, Erro};

const OK: &str = r#"{"regras_versao":"2026-12-18","resultados":[
  {"id":"cadunico","resultado":"sim"},{"id":"bolsa_familia","resultado":"sim"},{"id":"bpc","resultado":"nao"},
  {"id":"tarifa_social","resultado":"sim"},{"id":"isencao_cde","resultado":"nao"}]}"#;

#[test]
fn agente_nao_guarda_nem_apaga() {
    assert_eq!(logic::self_only_key(Some(b"did"), true), Err(Erro::AgenteNaoPode));
    assert!(logic::self_only_key(Some(b"did"), false).is_ok());
    assert_eq!(logic::self_only_key(None, false), Err(Erro::SemUsuario));
    assert!(logic::subject_key(Some(b"did")).is_ok());
}

#[test]
fn aceita_so_um_veredito_por_beneficio() {
    let regras = logic::regras().unwrap();
    assert!(logic::parse_resultado(&regras, OK.as_bytes()).is_ok());
    let faltando = OK.replace(r#",{"id":"isencao_cde","resultado":"nao"}"#, "");
    let repetido = OK.replace(r#"{"id":"isencao_cde""#, r#"{"id":"bpc""#);
    let desconhecido = OK.replace("isencao_cde", "aposentadoria");
    let valor_livre = OK.replace(r#""resultado":"nao"}]"#, r#""resultado":"renda 800"}]"#);
    let versao_livre = OK.replace("2026-12-18", "renda de 800 reais");
    for ruim in [faltando, repetido, desconhecido, valor_livre, versao_livre] {
        assert!(logic::parse_resultado(&regras, ruim.as_bytes()).is_err(), "{ruim}");
    }
}

#[test]
fn recusa_qualquer_resposta() {
    let regras = logic::regras().unwrap();
    // the 0.1.0 input: the six answers themselves
    let respostas = r#"{"renda_casa_centavos":80000,"pessoas":4,"idade":34,"deficiencia":false,"cadunico":"sim","bpc_na_casa":false}"#;
    assert!(logic::parse_resultado(&regras, respostas.as_bytes()).is_err());
    // a verdict with an answer smuggled next to it
    let colado = OK.replace(r#""regras_versao""#, r#""renda_casa_centavos":80000,"regras_versao""#);
    assert!(logic::parse_resultado(&regras, colado.as_bytes()).is_err());
    let no_item = OK.replace(r#"{"id":"bpc","resultado":"nao"}"#, r#"{"id":"bpc","resultado":"nao","idade":34}"#);
    assert!(logic::parse_resultado(&regras, no_item.as_bytes()).is_err());
}

#[test]
fn o_que_fica_guardado_so_tem_veredito() {
    let regras = logic::regras().unwrap();
    let r = logic::parse_resultado(&regras, OK.as_bytes()).unwrap();
    let guardado = serde_json::to_value(&r).unwrap();
    let mut chaves: Vec<String> = guardado.as_object().unwrap().keys().cloned().collect();
    chaves.sort();
    assert_eq!(chaves, ["regras_versao", "resultados"]);
    for item in guardado["resultados"].as_array().unwrap() {
        let mut k: Vec<&String> = item.as_object().unwrap().keys().collect();
        k.sort();
        assert_eq!(k, ["id", "resultado"]);
    }
}
