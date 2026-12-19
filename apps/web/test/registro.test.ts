import { registro } from "@trenoma/contracts/ejemplos";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { enviarPausa, ErrorRegistro, pedirRegistro, SIN_RESPUESTA_PAUSA } from "../src/lib/registro/api.ts";
import { cuandoLegible, masNuevoPrimero } from "../src/lib/registro/cuando.ts";

const original = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = original;
});

const pedido = { obraId: "obra-aromos", token: "jwt", base: "http://agente:4002/" };
const responder = (status: number, cuerpo: unknown) => new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });

test("cuándo: hoy, ayer o la fecha, en hora de Chile aunque venga en UTC", () => {
  const ahora = new Date("2026-12-19T13:00:00-03:00");
  assert.equal(cuandoLegible("2026-12-19T10:14:00-03:00", ahora), "Hoy 10:14");
  assert.equal(cuandoLegible("2026-12-18T22:02:00Z", ahora), "Ayer 19:02");
  assert.equal(cuandoLegible("2026-12-17T09:00:00-03:00", ahora), "17 dic 09:00");
});

test("del más nuevo al más antiguo comparando instantes", () => {
  const enUtc = { ...registro[0]!, id: "utc", cuando: "2026-12-18T14:00:00Z" }; // 11:00 en Chile
  assert.equal(masNuevoPrimero([...registro, enUtc])[0]!.id, "utc");
});

test("pide el registro con la obra y el token, sin empresa_id", async () => {
  let url = "";
  let auth = "";
  globalThis.fetch = (async (u: string, init: RequestInit) => {
    url = u;
    auth = new Headers(init.headers).get("Authorization") ?? "";
    return responder(200, registro);
  }) as typeof fetch;
  assert.equal((await pedirRegistro(pedido)).length, registro.length);
  assert.equal(url, "http://agente:4002/api/registro?obra_id=obra-aromos");
  assert.equal(auth, "Bearer jwt");
});

test("pausar manda el contrato pausarAgente y explica los errores", async () => {
  let cuerpo: unknown;
  globalThis.fetch = (async (_u: string, init: RequestInit) => {
    cuerpo = JSON.parse(String(init.body));
    assert.equal(init.method, "PUT");
    return responder(200, { activo: false });
  }) as typeof fetch;
  assert.deepEqual(await enviarPausa({ ...pedido, activo: false, motivo: "  Fin de la jornada " }), { activo: false });
  assert.deepEqual(cuerpo, { obra_id: "obra-aromos", activo: false, motivo: "Fin de la jornada" });

  await enviarPausa({ ...pedido, activo: true, motivo: "   " });
  assert.deepEqual(cuerpo, { obra_id: "obra-aromos", activo: true });

  globalThis.fetch = (async () => responder(403, { error: { codigo: "sin_permiso", mensaje: "x" } })) as typeof fetch;
  await assert.rejects(enviarPausa({ ...pedido, activo: false }), (e: Error) => e instanceof ErrorRegistro && /jefa de obra/.test(e.message));

  globalThis.fetch = (async () => {
    throw new Error("sin red");
  }) as typeof fetch;
  await assert.rejects(enviarPausa({ ...pedido, activo: false }), { message: SIN_RESPUESTA_PAUSA });
});
