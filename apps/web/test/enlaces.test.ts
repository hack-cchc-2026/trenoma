import assert from "node:assert/strict";
import { test } from "node:test";
import { urlAprobar, urlPlano } from "../src/lib/enlaces.ts";

test("Revisar en Aprobar abre el hallazgo tocado, con o sin obra", () => {
  assert.equal(urlAprobar("obra-1", "hal-101"), "/aprobar?obra=obra-1&ver=hal-101");
  assert.equal(urlAprobar(null, "hal-101"), "/aprobar?ver=hal-101");
  assert.equal(urlAprobar(null), "/aprobar");
});

test("Ver en plano lleva el hallazgo elegido", () => {
  assert.equal(urlPlano("obra 2", "hal-031"), "/plano?obra=obra+2&ver=hal-031");
  assert.equal(urlPlano(null, "hal-031"), "/plano?ver=hal-031");
  assert.equal(urlPlano("obra-1"), "/plano?obra=obra-1");
});
