import { hallazgos } from "@trenoma/contracts/ejemplos";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { ErrorPlano, pedirHallazgos, SIN_RUTA_HALLAZGOS } from "../src/lib/plano/api.ts";

const original = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = original;
});
function responder(status: number, cuerpo: unknown) {
  const pedidos: { url: string; auth: string | null }[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    pedidos.push({ url, auth: new Headers(init?.headers).get("Authorization") });
    return new Response(typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo), { status });
  }) as typeof fetch;
  return pedidos;
}

test("pedirHallazgos pide GET /api/hallazgos de la obra con el token y valida el contrato", async () => {
  const pedidos = responder(200, hallazgos);
  const lista = await pedirHallazgos({ obraId: "obra-1", token: "jwt", base: "http://agente:4001/" });
  assert.equal(lista.length, hallazgos.length);
  assert.deepEqual(pedidos, [{ url: "http://agente:4001/api/hallazgos?obra_id=obra-1", auth: "Bearer jwt" }]);
});

test("pedirHallazgos: ruta que no existe, error del contrato y formato malo", async () => {
  responder(404, "404 Not Found");
  await assert.rejects(pedirHallazgos({ obraId: "o", token: "t" }), (e: ErrorPlano) => e.message === SIN_RUTA_HALLAZGOS);
  responder(403, { error: { codigo: "sin_permiso", mensaje: "x" } });
  await assert.rejects(pedirHallazgos({ obraId: "o", token: "t" }), (e: ErrorPlano) => e.codigo === "sin_permiso");
  responder(200, [{ id: 1 }]);
  await assert.rejects(pedirHallazgos({ obraId: "o", token: "t" }), (e: ErrorPlano) => e.codigo === "respuesta_invalida");
});
