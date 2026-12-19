import { VistaAgente } from "@trenoma/contracts";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { enviarEncargo, pedirVivo } from "../src/lib/agente/api.ts";
import { crearVistaEjemplo, decidirEjemplo, marcarEjemplo } from "../src/lib/agente/ejemplo.ts";
import { conversaciones, pendientesDe, personasConFila } from "../src/lib/agente/vista.ts";

const original = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = original;
});
const sesion = { token: "jwt", base: "http://agente:4002/" };
const jefa = { id: "usr-carla", nombre: "Carla Muñoz" };
const AHORA = "2026-12-18T11:00:00-03:00";

test("los datos de ejemplo cumplen el contrato", () => {
  assert.doesNotThrow(() => VistaAgente.parse(crearVistaEjemplo()));
});

test("lo que necesita a la jefa: aprobar, cerrar, avisar en persona y lo que no tiene a nadie", () => {
  const v = crearVistaEjemplo();
  let p = pendientesDe(v);
  assert.deepEqual([p.aprobar.map((e) => e.id), p.cerrar.map((e) => e.id), p.avisar.length, p.sinNadie.map((s) => s.codigo)], [["enc-1"], ["enc-3"], 0, ["H-032"]]);

  // Sin celular, o si el último mensaje no le llegó, hay que avisarle en persona.
  v.encargos[1]!.estado = "enviado";
  v.mensajes.unshift({ ...v.mensajes[0]!, id: "x", con: v.encargos[1]!.trabajador, direccion: "sale", estado: "sin_whatsapp" });
  p = pendientesDe(v);
  assert.deepEqual(p.avisar.map((e) => e.id), ["enc-2"]);
  // Ya se le encargó a alguien: deja de pedir ayuda.
  v.encargos.push({ ...v.encargos[2]!, id: "enc-4", estado: "enviado", hallazgo: { ...v.encargos[2]!.hallazgo, codigo: "H-032" } });
  assert.equal(pendientesDe(v).sinNadie.length, 0);
});

test("primero quienes tienen trabajo, con su fila en orden, y aparte quienes no han llegado", () => {
  const { activas, ausentes } = personasConFila(crearVistaEjemplo());
  assert.deepEqual(activas.map((p) => [p.trabajador.nombre, p.fila.length]), [["J. Reyes", 1], ["M. Rojas", 0], ["L. Vega", 0]]);
  assert.ok(ausentes.every((p) => p.llego_en === null && p.fila.length === 0));
});

test("cada conversación va de lo más antiguo a lo más nuevo", () => {
  const [primera] = conversaciones(crearVistaEjemplo().mensajes);
  assert.equal(primera!.con.nombre, "M. Rojas");
  assert.deepEqual(primera!.mensajes.map((m) => m.id), ["men-1", "men-2", "men-3", "men-6"]);
});

test("en el ejemplo, decidir mueve la historia y no se puede repetir", () => {
  const v = crearVistaEjemplo();
  assert.deepEqual(decidirEjemplo(v, "enc-1", { accion: "aprobar" }, jefa, AHORA), { hallazgo_id: "hal-031", accion: "aprobar" });
  assert.equal(decidirEjemplo(v, "enc-1", { accion: "aprobar" }, jefa, AHORA), undefined);
  assert.equal(decidirEjemplo(v, "enc-3", { accion: "cerrar" }, jefa, AHORA)?.accion, "cerrar");
  assert.equal(marcarEjemplo(v, "tra-nunez", true, jefa, AHORA), true);
  assert.equal(marcarEjemplo(v, "nadie", true, jefa, AHORA), false);
  assert.equal(v.pasos[0]!.por_que, "Lo marcó Carla Muñoz.");
  assert.doesNotThrow(() => VistaAgente.parse(v));
});

test("pide y decide con la sesión, sin empresa_id, y explica los errores", async () => {
  const pedidos: string[] = [];
  let estado = 200;
  globalThis.fetch = (async (u: string, init: RequestInit) => {
    pedidos.push(`${init.method} ${u} ${new Headers(init.headers).get("Authorization")} ${init.body ?? ""}`.trim());
    const cuerpo = estado !== 200 ? { error: { codigo: "estado_invalido", mensaje: "H-031: ya no espera tu aprobación" } } : init.method === "GET" ? crearVistaEjemplo() : { ok: true };
    return new Response(JSON.stringify(cuerpo), { status: estado });
  }) as typeof fetch;
  await pedirVivo(sesion, "obra-aromos");
  await enviarEncargo(sesion, "enc/1", { accion: "aprobar" });
  assert.deepEqual(pedidos, ["GET http://agente:4002/api/agente/vivo?obra_id=obra-aromos Bearer jwt", 'POST http://agente:4002/api/agente/encargos/enc%2F1 Bearer jwt {"accion":"aprobar"}']);
  estado = 409;
  await assert.rejects(enviarEncargo(sesion, "enc-1", { accion: "aprobar" }), /ya no espera tu aprobación\./);
});
