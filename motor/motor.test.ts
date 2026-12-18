import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { avaliar, validar, type Regras, type Respostas } from "./motor.ts";

const regras: Regras = JSON.parse(readFileSync(new URL("../regras/regras.json", import.meta.url), "utf8"));
const casos: Array<{ nome: string; respostas: Respostas; esperado: Record<string, string> }> = JSON.parse(
  readFileSync(new URL("../regras/casos.json", import.meta.url), "utf8"),
);

for (const caso of casos) {
  test(caso.nome, () => {
    const obtido = Object.fromEntries(avaliar(regras, caso.respostas).map((a) => [a.id, a.resultado]));
    assert.deepEqual(obtido, caso.esperado);
  });
}

test("todo resultado traz motivo, guia e fonte", () => {
  for (const caso of casos) {
    for (const a of avaliar(regras, caso.respostas)) {
      assert.ok(a.motivos.length > 0 && a.motivos.every((m) => m.length > 0), `${a.id} sem motivo`);
      assert.match(a.guia, /^https:\/\/acervodocs\.com\/guias\//);
      assert.match(a.fonte.url, /^https:\/\//);
    }
  }
});

test("respostas inválidas são recusadas", () => {
  const ok = casos[0].respostas;
  assert.equal(validar(ok), null);
  assert.ok(validar({ ...ok, pessoas: 0 }));
  assert.ok(validar({ ...ok, renda_casa_centavos: -1 }));
  assert.ok(validar({ ...ok, renda_casa_centavos: 10.5 }));
  assert.ok(validar({ ...ok, cadunico: "talvez" as never }));
});

test("nenhum texto tem o traço longo", () => {
  assert.ok(!JSON.stringify(regras).includes(String.fromCharCode(0x2014)));
});
