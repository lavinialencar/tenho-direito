//! `z:<tenant>:tenho-direito`: checks Brazilian social benefit eligibility
//! inside the T3N enclave. The person saves their household answers (income,
//! household size, age, disability, Cadastro Único, BPC at home); the contract
//! evaluates them against `regras/regras.json` and returns yes / maybe / no per
//! benefit with the reasons and the legal source. An agent the person grants
//! `conferir` gets the verdicts only, never an answer value.
//!
//! Map (create it before first use, read/write for this contract only):
//! - `respostas`: `hex(person DID)` -> the person's answers as JSON.

extern crate alloc;

pub mod logic;

#[cfg(target_arch = "wasm32")]
mod guest {
    use alloc::format;
    use alloc::string::{String, ToString};
    use alloc::vec::Vec;

    use serde_json::json;

    use super::logic::{self, Avaliacao, Erro};

    wit_bindgen::generate!({
        world: "tenho-direito",
        path: "wit",
        generate_all,
    });

    use exports::z::tenho_direito::contracts::{GenericInput, Guest};
    use host::interfaces::{kv_store, logging};
    use host::tenant::tenant_context;

    fn mapa() -> String {
        format!("z:{}:{}", hex::encode(tenant_context::tenant_did()), logic::MAP_TAIL)
    }

    fn reply(value: serde_json::Value) -> Result<Vec<u8>, String> {
        serde_json::to_vec(&value).map_err(|e| e.to_string())
    }

    fn contagem(av: &[Avaliacao], r: &str) -> String {
        av.iter().filter(|a| a.resultado == r).count().to_string()
    }

    fn resposta(av: Vec<Avaliacao>, op: &str, versao: String) -> Result<Vec<u8>, String> {
        // `custom` becomes labels on this call's activity-log entry: counts only, no answer values.
        let custom = json!({
            "op": op,
            "regras_versao": versao,
            "sim": contagem(&av, "sim"),
            "talvez": contagem(&av, "talvez"),
            "nao": contagem(&av, "nao"),
        });
        reply(json!({ "resultados": av, "regras_versao": custom["regras_versao"], "custom": custom }))
    }

    struct Component;

    impl Guest for Component {
        fn guardar(req: GenericInput) -> Result<Vec<u8>, String> {
            let key = logic::self_only_key(tenant_context::calling_user_did().as_deref(), tenant_context::is_delegated())
                .map_err(|e| e.to_string())?;
            let bytes = req.input.as_deref().ok_or_else(|| Erro::EntradaInvalida("missing input".to_string()).to_string())?;
            let respostas = logic::parse_respostas(bytes).map_err(|e| e.to_string())?;
            let regras = logic::regras().map_err(|e| e.to_string())?;
            let av = logic::avaliar(&regras, &respostas).map_err(|e| e.to_string())?;
            let guardado = serde_json::to_vec(&respostas).map_err(|e| e.to_string())?;
            kv_store::put(&mapa(), &key, &guardado)?;
            // Never log a value, only that something happened.
            logging::info("guardar: answers saved")?;
            resposta(av, "guardar", regras["versao"].as_str().unwrap_or("").to_string())
        }

        fn conferir(_req: GenericInput) -> Result<Vec<u8>, String> {
            let key = logic::subject_key(tenant_context::calling_user_did().as_deref()).map_err(|e| e.to_string())?;
            let bytes = kv_store::get(&mapa(), &key)?.ok_or_else(|| Erro::SemRespostas.to_string())?;
            let respostas: logic::Respostas = serde_json::from_slice(&bytes).map_err(|_| Erro::RespostasCorrompidas.to_string())?;
            let regras = logic::regras().map_err(|e| e.to_string())?;
            let av = logic::avaliar(&regras, &respostas).map_err(|e| e.to_string())?;
            resposta(av, "conferir", regras["versao"].as_str().unwrap_or("").to_string())
        }

        fn esquecer(_req: GenericInput) -> Result<Vec<u8>, String> {
            let key = logic::self_only_key(tenant_context::calling_user_did().as_deref(), tenant_context::is_delegated())
                .map_err(|e| e.to_string())?;
            let apagado = kv_store::delete(&mapa(), &key)?;
            logging::info("esquecer: answers deleted")?;
            reply(json!({ "apagado": apagado, "custom": { "op": "esquecer" } }))
        }
    }

    export!(Component);
}
