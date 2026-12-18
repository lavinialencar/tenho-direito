// Empacota o módulo do cofre (cofre.ts + SDK da Terminal 3) pra página do Acervo.
// Uso: node pagina/build.mjs [pasta do site do Acervo]. Sem pasta, deixa em pagina/dist/.
// No Acervo, o módulo mora em site/public/tenho-direito/cofre/ e só baixa quando a pessoa pede o código.
import { build } from "../adaptador/node_modules/esbuild/lib/main.js";
import { copyFileSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
const destino = process.argv[2] ? join(process.argv[2], "public/tenho-direito/cofre") : "pagina/dist";
rmSync(destino, { recursive: true, force: true });
mkdirSync(destino, { recursive: true });
await build({ entryPoints: ["pagina/cofre.ts"], bundle: true, format: "esm", platform: "browser", target: "es2022", outfile: join(destino, "cofre.js"),
  nodePaths: ["adaptador/node_modules"], external: ["node:*"], minify: true, logLevel: "warning", legalComments: "linked" });
copyFileSync("adaptador/node_modules/@terminal3/t3n-sdk/dist/wasm/generated/session.core.wasm", join(destino, "session.core.wasm"));
console.log("cofre em", destino);
