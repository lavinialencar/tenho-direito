// Workers não deixam compilar WASM em tempo de execução: troca cada compilação do SDK
// por um módulo .wasm importado de forma estática (o Cloudflare compila no envio).
import { writeFileSync } from "node:fs";
export const troca = (saida) => ({ name: "wasm-estatico", setup(b) {
  b.onLoad({ filter: /generated[\/\\]session\.js$/ }, async (a) => {
    const fs = await import("node:fs/promises");
    let s = await fs.readFile(a.path, "utf8");
    const alvo = "fetchCompile(new URL('./session.core.wasm', import.meta.url))";
    if (!s.includes(alvo)) throw new Error("alvo não achado");
    let cab = 'import __coreWasm from "./session.core.wasm";\n';
    s = s.replace(alvo, "Promise.resolve(__coreWasm)");
    let n = 0;
    s = s.replace(/base64Compile\(['"]([A-Za-z0-9+/=]+)['"]\)/g, (_, b64) => {
      const nome = `session.aux${n}.wasm`;
      writeFileSync(`${saida}/${nome}`, Buffer.from(b64, "base64"));
      cab += `import __aux${n} from "./${nome}";\n`;
      return `Promise.resolve(__aux${n++})`;
    });
    console.log(`wasm auxiliares trocados: ${n}`);
    return { contents: cab + s, loader: "js" };
  });
  // Verificador da atestação do enclave (wasm-bindgen): initSync aceita um módulo pronto.
  b.onLoad({ filter: /t3n-sdk[\/\\]dist[\/\\]index\.esm\.js$/ }, async (a) => {
    const fs = await import("node:fs/promises");
    let s = await fs.readFile(a.path, "utf8");
    const alvo = "base64ToBytes(WASM_BYTES_B64)";
    if (s.split(alvo).length !== 2) throw new Error("verificador não achado");
    s = 'import __verWasm from "./session.ver.wasm";\n' + s.replace(alvo, "__verWasm");
    return { contents: s, loader: "js" };
  });
}});
