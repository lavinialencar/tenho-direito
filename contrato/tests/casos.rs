//! The same cases the TypeScript engine runs (`regras/casos.json`): both
//! engines must give identical verdicts for every benefit.

use std::collections::BTreeMap;

use serde_json::Value;
use tenho_direito::logic::{self, Erro, Respostas};

const CASOS: &str = include_str!("../../regras/casos.json");

#[test]
fn casos_compartilhados() {
    let regras = logic::regras().expect("regras.json parses");
    let casos: Vec<Value> = serde_json::from_str(CASOS).unwrap();
    assert!(casos.len() >= 10);
    for caso in casos {
        let r: Respostas = serde_json::from_value(caso["respostas"].clone()).unwrap();
        let obtido: BTreeMap<String, String> =
            logic::avaliar(&regras, &r).unwrap().into_iter().map(|a| (a.id, a.resultado.to_string())).collect();
        let esperado: BTreeMap<String, String> = serde_json::from_value(caso["esperado"].clone()).unwrap();
        assert_eq!(obtido, esperado, "caso: {}", caso["nome"]);
    }
}

#[test]
fn agente_nao_guarda_nem_apaga() {
    assert_eq!(logic::self_only_key(Some(b"did"), true), Err(Erro::AgenteNaoPode));
    assert!(logic::self_only_key(Some(b"did"), false).is_ok());
    assert_eq!(logic::self_only_key(None, false), Err(Erro::SemUsuario));
    assert!(logic::subject_key(Some(b"did")).is_ok());
}

#[test]
fn respostas_invalidas() {
    let ok = r#"{"renda_casa_centavos":60000,"pessoas":3,"idade":32,"deficiencia":false,"cadunico":"sim","bpc_na_casa":false}"#;
    assert!(logic::parse_respostas(ok.as_bytes()).is_ok());
    for ruim in [
        r#"{"renda_casa_centavos":60000,"pessoas":0,"idade":32,"deficiencia":false,"cadunico":"sim","bpc_na_casa":false}"#,
        r#"{"renda_casa_centavos":-1,"pessoas":3,"idade":32,"deficiencia":false,"cadunico":"sim","bpc_na_casa":false}"#,
        r#"{"renda_casa_centavos":60000,"pessoas":3,"idade":32,"deficiencia":false,"cadunico":"talvez","bpc_na_casa":false}"#,
        r#"{"renda_casa_centavos":60000,"pessoas":3,"idade":32,"deficiencia":false,"cadunico":"sim","bpc_na_casa":false,"cpf":"1"}"#,
    ] {
        assert!(logic::parse_respostas(ruim.as_bytes()).is_err(), "{ruim}");
    }
}

#[test]
fn resultado_nao_devolve_valor_da_resposta() {
    let regras = logic::regras().unwrap();
    let r: Respostas = serde_json::from_str(
        r#"{"renda_casa_centavos":123457,"pessoas":3,"idade":47,"deficiencia":false,"cadunico":"sim","bpc_na_casa":false}"#,
    )
    .unwrap();
    let saida = serde_json::to_string(&logic::avaliar(&regras, &r).unwrap()).unwrap();
    assert!(!saida.contains("123457") && !saida.contains("1234,57") && !saida.contains("47"));
}
