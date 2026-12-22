# Tenho direito? (Am I eligible?)

Six questions that tell a Brazilian household whether the law's income rules point to yes, maybe or no for five federal benefits: Cadastro Único, Bolsa Família, BPC, Tarifa Social de Energia and the CDE exemption. Each answer cites the law the limit comes from.

Live at **https://acervodocs.com/tenho-direito**, part of [Acervo](https://acervodocs.com), free guides to adult paperwork in Brazil. No account is needed to get a result. The Terminal 3 vault comes after the result, and only if the person wants it.

Demo video (1:54): **https://youtu.be/jol2excyDXQ**

## Try it in 30 seconds

The page is in Portuguese. **https://acervodocs.com/tenho-direito?exemplo** opens with the answers below already filled in and the result on screen. To try it by hand, type these answers (a family of four earning R$ 800 a month):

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

1. **The answers never leave the phone.** Rules, limits and sources live in [`regras/regras.json`](regras/regras.json). The engine ([`motor/motor.ts`](motor/motor.ts)) evaluates the six answers in the browser and never sends them. When the result appears, the Acervo page sends one request with an empty body ([`visto.js`](https://github.com/lavinialencar/acervo/blob/bffbd7490cd9d61298f1744e6b9df2d3cebbe741/site/functions/api/tenho-direito/visto.js)), and the site adds 1 to that day's count.
2. **The vault is optional and keeps only the result.** After the result, the person can store it in a Terminal 3 vault, signing in with an email code. What goes in, encrypted, is one verdict per benefit (sim, talvez or nao) and the rules version. The contract [`contrato/`](contrato/src/lib.rs) (Rust, WASM) refuses anything else: `guardar` stores the result, `conferir` reads it, `esquecer` deletes it, along with anything the earlier version 0.1.0 kept.
3. **The agent reads the verdict and nothing else.** The person delegates only `conferir` to the "Acervo explicador" agent. Since the vault holds no income, age or health answer, there is none for the agent to see.
4. **The gatekeeper is free.** [`adaptador/porteiro.ts`](adaptador/porteiro.ts) runs on GitHub Actions ([workflow](.github/workflows/porteiro.yml)). The site wakes it up when someone creates a vault; a schedule set to every 10 minutes is the backup, though GitHub may delay scheduled runs. It adds the new DID to the Acervo organization and gives it credit, so the person never handles a token. Cloudflare's free plan only proxies the node ([`cloudflare/functions/t3n`](cloudflare/functions/t3n)) and calls the agent.

## Check the privacy claim

| Claim | Where |
|---|---|
| The vault module sends only the verdict per benefit | [`pagina/cofre.ts` line 117](https://github.com/lavinialencar/tenho-direito/blob/cef1dbb57e56f2dc0c06e489b4b91bf8ba53c3db/pagina/cofre.ts#L117) |
| The contract refuses the answers, even one field smuggled next to a verdict | test `recusa_qualquer_resposta`, [`contrato/tests/casos.rs` line 34](https://github.com/lavinialencar/tenho-direito/blob/cef1dbb57e56f2dc0c06e489b4b91bf8ba53c3db/contrato/tests/casos.rs#L34) |
| What is stored holds only benefit ids and verdicts | test `o_que_fica_guardado_so_tem_veredito`, [line 47](https://github.com/lavinialencar/tenho-direito/blob/cef1dbb57e56f2dc0c06e489b4b91bf8ba53c3db/contrato/tests/casos.rs#L47) |
| One verdict per known benefit, sim, talvez or nao only | test `aceita_so_um_veredito_por_beneficio`, [line 20](https://github.com/lavinialencar/tenho-direito/blob/cef1dbb57e56f2dc0c06e489b4b91bf8ba53c3db/contrato/tests/casos.rs#L20) |
| The page delegates one function, `conferir`, and nothing else | [`pagina/cofre.ts` line 119](https://github.com/lavinialencar/tenho-direito/blob/cef1dbb57e56f2dc0c06e489b4b91bf8ba53c3db/pagina/cofre.ts#L119) |
| The agent's call sends an empty input | [`cloudflare/fonte/explicar.ts` line 11](https://github.com/lavinialencar/tenho-direito/blob/cef1dbb57e56f2dc0c06e489b4b91bf8ba53c3db/cloudflare/fonte/explicar.ts#L11) |
| The agent can't store or delete | test `agente_nao_guarda_nem_apaga`, [line 12](https://github.com/lavinialencar/tenho-direito/blob/cef1dbb57e56f2dc0c06e489b4b91bf8ba53c3db/contrato/tests/casos.rs#L12) |

Run the tests yourself (Node 22.6 or newer, Rust stable):

```bash
node --test motor/motor.test.ts        # 13 pass, 0 fail
cd contrato && cargo test              # 4 passed
```

## Traction

**Live dashboard: [acervodocs.com/tenho-direito/tracao](https://acervodocs.com/tenho-direito/tracao).** After every gatekeeper run, [`adaptador/painel.ts`](adaptador/painel.ts) reads the Terminal 3 activity log as the Acervo admin and writes [`traction.json`](https://github.com/lavinialencar/tenho-direito/blob/painel/traction.json) to the `painel` branch. It holds counts only: outside users and the author's own tests in separate columns, new people per day, and the seq_no and hash of the last log entry read. Credits are estimated from the measured cost per call.

Counted on 19 Dec 2026, 03:55 UTC, under contract 0.1.0, which stored the answers. Since 21 Dec, contract 0.2.0 stores only the result. The page goes out to users on 23 Dec 2026, so the outside numbers are still zero.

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
| `regras/` | rules, limits and the 10 test cases of the engine |
| `motor/` | the on-device engine and its tests |
| `contrato/` | the T3N contract that keeps the result (guardar, conferir, esquecer) and its tests |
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
