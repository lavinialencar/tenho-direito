# Tenho direito? (Am I eligible?)

Six questions that tell a Brazilian household whether the law's income rules point to yes, maybe or no for five federal benefits: Cadastro Único, Bolsa Família, BPC, Tarifa Social de Energia and the CDE exemption. Each answer cites the law the limit comes from.

Live at **https://acervodocs.com/tenho-direito**, part of [Acervo](https://acervodocs.com), free guides to adult paperwork in Brazil. No account is needed to get a result. The Terminal 3 vault comes after the result, and only if the person wants it.

## Try it in 30 seconds

The page is in Portuguese. Type these answers to see a full result (a family of four earning R$ 800 a month):

| # | Question | Answer |
|---|---|---|
| 1 | Household income per month | `800` |
| 2 | People living in the house | `4` |
| 3 | Your age | `34` |
| 4 | Disability or long-term health condition? | Não (no) |
| 5 | Is the family in Cadastro Único? | Sim (yes) |
| 6 | Does anyone receive BPC? | Não (no) |

Result: 3 benefits say yes (Cadastro Único, Bolsa Família, Tarifa Social), 2 say no (BPC, CDE exemption), each with the reason and the law.

## How it works

1. **The math runs on the device.** Rules, limits and sources live in [`regras/regras.json`](regras/regras.json). The engine ([`motor/motor.ts`](motor/motor.ts)) reads them and never sends an answer anywhere.
2. **The vault is optional.** After the result, the person can store the answers in a Terminal 3 vault, signing in with an email code. The answers go encrypted into the contract [`contrato/`](contrato/src/lib.rs) (Rust, WASM): `guardar` stores, `conferir` checks, `esquecer` deletes.
3. **The agent sees verdicts, not data.** The person delegates only `conferir` to the "Acervo explicador" agent. The contract runs the same rules inside the enclave and hands the agent yes, maybe or no for each benefit. Income, age and health answers never reach it.
4. **The gatekeeper is free.** [`adaptador/porteiro.ts`](adaptador/porteiro.ts) runs on GitHub Actions ([workflow](.github/workflows/porteiro.yml)). The site wakes it up when someone creates a vault; a schedule set to every 10 minutes is the backup, though GitHub may delay scheduled runs. It adds the new DID to the Acervo organization and gives it credit, so the person never handles a token. Cloudflare's free plan only proxies the node ([`cloudflare/functions/t3n`](cloudflare/functions/t3n)) and calls the agent.

## Check the privacy claim

| Claim | Where |
|---|---|
| The page delegates one function, `conferir`, and nothing else | [`pagina/cofre.ts` line 117](https://github.com/lavinialencar/tenho-direito/blob/1add50c87c59396ababfe4d61418d31d21f28327/pagina/cofre.ts#L117) |
| The agent's call sends an empty input | [`cloudflare/fonte/explicar.ts` line 11](https://github.com/lavinialencar/tenho-direito/blob/1add50c87c59396ababfe4d61418d31d21f28327/cloudflare/fonte/explicar.ts#L11) |
| The agent can't store or delete | test `agente_nao_guarda_nem_apaga`, [`contrato/tests/casos.rs` line 26](https://github.com/lavinialencar/tenho-direito/blob/1add50c87c59396ababfe4d61418d31d21f28327/contrato/tests/casos.rs#L26) |
| A result never carries an answer | test `resultado_nao_devolve_valor_da_resposta`, [line 48](https://github.com/lavinialencar/tenho-direito/blob/1add50c87c59396ababfe4d61418d31d21f28327/contrato/tests/casos.rs#L48) |
| Engine and contract agree on the same 10 cases | [`regras/casos.json`](regras/casos.json), test `casos_compartilhados` ([line 12](https://github.com/lavinialencar/tenho-direito/blob/1add50c87c59396ababfe4d61418d31d21f28327/contrato/tests/casos.rs#L12)) and [`motor/motor.test.ts`](motor/motor.test.ts) |

Run the tests yourself (Node 22.6 or newer, Rust stable):

```bash
node --test motor/motor.test.ts        # 13 pass, 0 fail
cd contrato && cargo test              # 4 passed
```

## Traction

Counted on 19 Dec 2026, 03:55 UTC. The page goes out to users on 23 Dec 2026, so the outside numbers are still zero.

| Measure | Count | Whose |
|---|---|---|
| Vaults admitted to the Acervo organization | 1 | the author's own, from the first real run on 18 Dec |
| Vaults from outside users | 0 | |
| Agent `conferir` calls seen by the organization | 4 | all on the author's test data |
| Agent `guardar` attempts denied by the network | 1 | the author's test of the delegation limit |

Anyone can check the vault count: every [gatekeeper run](https://github.com/lavinialencar/tenho-direito/actions/workflows/porteiro.yml) prints a `membros: N` line (members besides the admin) and never a full DID. This table will be updated with the real numbers on 24 Dec 2026.

## Removing Terminal 3

The page works without it. In [Acervo](https://github.com/lavinialencar/acervo), set `TENHO_DIREITO_COFRE = false` in `tenho-direito/site/src/data/config.ts`, or delete the vault component, `site/public/tenho-direito/cofre/` and the two function folders.

## Layout

| Folder | What |
|---|---|
| `regras/` | rules, limits and the 10 shared test cases |
| `motor/` | the on-device engine and its tests |
| `contrato/` | the T3N contract (guardar, conferir, esquecer) and its tests |
| `adaptador/` | SDK scripts: registration, gatekeeper, agent, test runs |
| `pagina/` | the vault module Acervo loads on demand |
| `cloudflare/` | node proxy, gatekeeper wake-up and agent call |
| `navegador/` | a browser test page for the SDK handshake through the same-origin proxy |
| `porteiro/` | an experiment running the SDK inside a Cloudflare Worker (static WASM); the live gatekeeper is `adaptador/porteiro.ts` |
| `.github/workflows/` | the gatekeeper schedule |

## Who built it

Built solo by Lavínia Alencar, an analytics engineer (BSc in Computer Science, UFPA) with more than three years of data engineering work.

## License

Apache 2.0.
