import assert from "node:assert/strict";
import { test } from "node:test";
import { pesos, repartir } from "./dinero";

test("formatea centavos como pesos mexicanos", () => {
  assert.equal(pesos(124000), "$1,240");
  assert.equal(pesos(27600), "$276");
  assert.equal(pesos(12050), "$120.50");
  assert.equal(pesos(0), "$0");
  assert.equal(pesos(-5500), "-$55");
});

test("repartir no pierde ni un centavo", () => {
  // $120 entre 3 cae exacto; el guacamole del demo depende de esto.
  assert.deepEqual(repartir(12000, 3), [4000, 4000, 4000]);
  // 100 centavos entre 3 no cae exacto: alguien paga un centavo mas, pero la
  // suma tiene que seguir dando 100.
  const partes = repartir(100, 3);
  assert.deepEqual(partes, [34, 33, 33]);
  assert.equal(partes.reduce((a, b) => a + b, 0), 100);
});
