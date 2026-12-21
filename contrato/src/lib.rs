//! `z:<tenant>:tenho-direito`: keeps a Brazilian family's benefit result in the
//! person's T3N vault. The six answers (income, household size, age,
//! disability, Cadastro Único, BPC at home) are evaluated on the phone and never
//! leave it; only the verdict per benefit (sim / talvez / nao) is stored here.
//! An agent the person grants `conferir` can read that verdict and nothing else.
//!
//! Maps (create them before first use, read/write for this contract only):
//! - `resultados`: `hex(person DID)` -> the person's verdicts as JSON.
//! - `respostas`: left by version 0.1.0, which stored answers; `esquecer` clears it.

extern crate alloc;

pub mod logic;

#[cfg(target_arch = "wasm32")]
mod guest {
    use alloc::format;
    use alloc::string::{String, ToString};
    use alloc::vec::Vec;

    use serde_json::json;

    use super::logic::{self, Erro, Resultado};

    wit_bindgen::generate!({
        world: "tenho-direito",
        path: "wit",
        generate_all,
    });

    use exports::z::tenho_direito::contracts::{GenericInput, Guest};
    use host::interfaces::{kv_store, logging};
    use host::tenant::tenant_context;

    fn mapa(tail: &str) -> String {
        format!("z:{}:{}", hex::encode(tenant_context::tenant_did()), tail)
    }

    fn reply(value: serde_json::Value) -> Result<Vec<u8>, String> {
        serde_json::to_vec(&value).map_err(|e| e.to_string())
    }

    fn resposta(r: &Resultado, op: &str) -> Result<Vec<u8>, String> {
        // `custom` becomes labels on this call's activity-log entry: counts only.
        let custom = json!({
            "op": op,
            "regras_versao": r.regras_versao,
            "sim": logic::contagem(r, "sim"),
            "talvez": logic::contagem(r, "talvez"),
            "nao": logic::contagem(r, "nao"),
        });
        reply(json!({ "resultados": r.resultados, "regras_versao": r.regras_versao, "custom": custom }))
    }

    struct Component;

    impl Guest for Component {
        fn guardar(req: GenericInput) -> Result<Vec<u8>, String> {
            let key = logic::self_only_key(tenant_context::calling_user_did().as_deref(), tenant_context::is_delegated())
                .map_err(|e| e.to_string())?;
            let bytes = req.input.as_deref().ok_or_else(|| Erro::EntradaInvalida("missing input".to_string()).to_string())?;
            let regras = logic::regras().map_err(|e| e.to_string())?;
            let r = logic::parse_resultado(&regras, bytes).map_err(|e| e.to_string())?;
            let guardado = serde_json::to_vec(&r).map_err(|e| e.to_string())?;
            kv_store::put(&mapa(logic::MAP_TAIL), &key, &guardado)?;
            logging::info("guardar: result saved")?;
            resposta(&r, "guardar")
        }

        fn conferir(_req: GenericInput) -> Result<Vec<u8>, String> {
            let key = logic::subject_key(tenant_context::calling_user_did().as_deref()).map_err(|e| e.to_string())?;
            let bytes = kv_store::get(&mapa(logic::MAP_TAIL), &key)?.ok_or_else(|| Erro::SemResultado.to_string())?;
            let r: Resultado = serde_json::from_slice(&bytes).map_err(|_| Erro::ResultadoCorrompido.to_string())?;
            resposta(&r, "conferir")
        }

        fn esquecer(_req: GenericInput) -> Result<Vec<u8>, String> {
            let key = logic::self_only_key(tenant_context::calling_user_did().as_deref(), tenant_context::is_delegated())
                .map_err(|e| e.to_string())?;
            let apagado = kv_store::delete(&mapa(logic::MAP_TAIL), &key)?;
            // Whatever 0.1.0 stored for this person goes too. A failure here must not block the main delete.
            let antigo = kv_store::delete(&mapa(logic::MAP_ANTIGO), &key).unwrap_or(false);
            logging::info("esquecer: deleted")?;
            reply(json!({ "apagado": apagado || antigo, "custom": { "op": "esquecer" } }))
        }
    }

    export!(Component);
}
