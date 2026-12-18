# Tenho direito? (Am I eligible?)

Six questions that tell a Brazilian household whether the law's income rules point to yes, maybe or no for five federal benefits: Cadastro Único, Bolsa Família, BPC, Tarifa Social de Energia and the CDE exemption. Each answer cites the law the limit comes from.

Live at **https://acervodocs.com/tenho-direito**, part of [Acervo](https://acervodocs.com), free guides to adult paperwork in Brazil.

## How it works

1. **The math runs on the device.** Rules, limits and sources live in `regras/regras.json`. The engine (`motor/motor.ts`) reads them and never sends an answer anywhere.
2. **The vault is optional.** After the result, the person can store the answers in a Terminal 3 vault, signing in with an email code. The answers go encrypted into the contract `contrato/` (Rust, WASM): `guardar` stores, `conferir` checks, `esquecer` deletes.
3. **The agent sees verdicts, not data.** The person delegates only `conferir` to the "Acervo explicador" agent. The contract runs the same rules inside the enclave and hands the agent yes, maybe or no for each benefit. Income, age and health answers never reach it.
4. **The gatekeeper is free.** `porteiro` runs on GitHub Actions. The site wakes it up when someone creates a vault, and a 10 minute schedule backs it up. It adds the new DID to the Acervo organization and gives it credit. Cloudflare's free plan only proxies the node (`cloudflare/functions/t3n`) and calls the agent.

## Removing Terminal 3

The page works without it. In Acervo, set `TENHO_DIREITO_COFRE = false` in `site/src/data/config.ts`, or delete the vault component, `public/tenho-direito/cofre/` and the two function folders.

## Layout

| Folder | What |
|---|---|
| `regras/` | rules, limits and test cases |
| `motor/` | the on-device engine and its tests |
| `contrato/` | the T3N contract (guardar, conferir, esquecer) |
| `adaptador/` | SDK scripts: registration, gatekeeper, agent, test runs |
| `pagina/` | the vault module Acervo loads on demand |
| `cloudflare/` | node proxy, gatekeeper wake-up and agent call |

## License

Apache 2.0.
