// Empacota a página: motor + regras + SDK da Terminal 3 (carregado só quando a pessoa abre o cofre).
import { build } from "../adaptador/node_modules/esbuild/lib/main.js";
import { copyFileSync, mkdirSync } from "node:fs";
mkdirSync("pagina/dist", { recursive: true });
await build({ entryPoints: ["pagina/app.ts"], bundle: true, splitting: true, format: "esm", platform: "browser", target: "es2022", outdir: "pagina/dist",
  nodePaths: ["adaptador/node_modules"], external: ["node:*"], minify: true, logLevel: "warning", chunkNames: "t3n-[hash]" });
copyFileSync("adaptador/node_modules/@terminal3/t3n-sdk/dist/wasm/generated/session.core.wasm", "pagina/dist/session.core.wasm");
copyFileSync("pagina/index.html", "pagina/dist/index.html");
copyFileSync("pagina/estilo.css", "pagina/dist/estilo.css");
