import { EntradaDecision, Hallazgo } from "@trenoma/contracts";
import { cuadrillas, hallazgos, usuarios } from "@trenoma/contracts/ejemplos";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { enviarDecision } from "../src/lib/hallazgos/api.ts";
import { aplicarDecision, armarCambio, ErrorDecision, porRevisar, resumenDecision, SIN_RESPUESTA } from "../src/lib/hallazgos/decidir.ts";

const original = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = original;
});

const buscar = (codigo: string) => hallazgos.find((h) => h.codigo === codigo)!;
const baranda = buscar("H-031"); // rojo, con cuadrilla propuesta
const ventana = buscar("H-032"); // amarillo, sin cuadrilla
const contexto = {
  quien: { id: usuarios.jefa_obra.sub, nombre: usuarios.jefa_obra.nombre },
  ahora: "2026-12-19T10:00:00-03:00",
  cuadrillas,
};
const igual = { prioridad: baranda.prioridad, cuadrillaId: "cua-gruesa-2", trabajadorId: "tra-reyes", motivo: "Porque sí" };

test("por revisar: solo propuestas, lo rojo primero y lo más antiguo antes", () => {
  const antigua = { ...ventana, id: "x", codigo: "H-001", creado_en: "2026-12-17T08:00:00-03:00" };
  // 12:00Z son las 09:00 en Chile: ordenar por texto la dejaría al final.
  const enUtc = { ...ventana, id: "y", codigo: "H-002", creado_en: "2026-12-18T12:00:00Z" };
  assert.deepEqual(
    porRevisar([...hallazgos, enUtc, antigua]).map((h) => h.codigo),
    ["H-031", "H-001", "H-002", "H-032"],
  );
});

test("cada decisión deja un hallazgo que cumple el contrato", () => {
  const aprobado = Hallazgo.parse(aplicarDecision(baranda, { accion: "aprobar" }, contexto));
  assert.equal(aprobado.estado, "aprobado");
  assert.deepEqual(aprobado.asignacion, baranda.asignacion_propuesta);
  assert.equal(aprobado.aprobado_por?.nombre, "Carla Muñoz");
  assert.equal(resumenDecision(aprobado), "Aprobaste H-031: J. Reyes, Cuadrilla Obra gruesa 2.");

  const asignacion = { cuadrilla_id: "cua-terminaciones", trabajador_id: null };
  const cambiado = Hallazgo.parse(aplicarDecision(ventana, { accion: "cambiar", prioridad: "verde", asignacion, motivo: "m" }, contexto));
  assert.equal(cambiado.estado, "modificado");
  assert.equal(cambiado.prioridad, "verde");
  assert.equal(cambiado.asignacion_propuesta, null, "lo que propuso el agente no cambia");
  assert.equal(resumenDecision(cambiado), "Aprobaste H-032 con cambios: Cuadrilla Terminaciones.");

  const rechazado = Hallazgo.parse(aplicarDecision(baranda, { accion: "rechazar", motivo: "m" }, contexto));
  assert.equal(rechazado.asignacion, null);
  assert.equal(resumenDecision(rechazado), "Rechazaste H-031.");
});

test("no deja decidir dos veces, aprobar sin cuadrilla ni asignar a alguien de otra cuadrilla", () => {
  const aprobado = aplicarDecision(baranda, { accion: "aprobar" }, contexto);
  assert.throws(() => aplicarDecision(aprobado, { accion: "rechazar", motivo: "m" }, contexto), /ya está aprobado/);
  assert.throws(() => aplicarDecision(ventana, { accion: "aprobar" }, contexto), /no trae cuadrilla/);
  assert.throws(() => aplicarDecision(ventana, { accion: "cambiar", prioridad: "rojo", motivo: "m" }, contexto), /Falta elegir la cuadrilla/);
  const cruzada = { cuadrilla_id: "cua-electrica", trabajador_id: "tra-reyes" };
  assert.throws(() => aplicarDecision(baranda, { accion: "cambiar", asignacion: cruzada, motivo: "m" }, contexto), ErrorDecision);
});

test("el formulario manda solo lo que cambió y siempre cumple el contrato", () => {
  const prioridad = armarCambio(baranda, { ...igual, prioridad: "amarillo", motivo: "  Ya hay cinta  " }).decision;
  assert.deepEqual(EntradaDecision.parse(prioridad), { accion: "cambiar", prioridad: "amarillo", motivo: "Ya hay cinta" });
  const persona = armarCambio(baranda, { ...igual, trabajadorId: "" }).decision;
  assert.deepEqual(EntradaDecision.parse(persona), {
    accion: "cambiar",
    asignacion: { cuadrilla_id: "cua-gruesa-2", trabajador_id: null },
    motivo: "Porque sí",
  });
});

test("el formulario pide cuadrilla y motivo, y avisa si no cambió nada", () => {
  const vacio = armarCambio(ventana, { prioridad: ventana.prioridad, cuadrillaId: "", trabajadorId: "", motivo: " " });
  assert.equal(vacio.decision, undefined);
  assert.deepEqual(Object.keys(vacio.errores!), ["cuadrilla", "motivo"]);
  assert.match(armarCambio(baranda, igual).errores!.general!, /No cambiaste nada/);
});

test("enviarDecision llama al contrato con el token y traduce los errores", async () => {
  const pedidos: unknown[] = [];
  const responder = (status: number, cuerpo: string) => {
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      const auth = new Headers(init?.headers).get("Authorization");
      pedidos.push({ url, metodo: init?.method, auth, cuerpo: JSON.parse(String(init?.body)) });
      return new Response(cuerpo, { status });
    }) as typeof fetch;
  };
  const error = (codigo: string, mensaje: string) => JSON.stringify({ error: { codigo, mensaje } });
  const entrada = { hallazgoId: "a/../b", decision: { accion: "aprobar" } as const, token: "jwt", base: "http://agente:4001/" };

  responder(200, JSON.stringify(aplicarDecision(baranda, { accion: "aprobar" }, contexto)));
  assert.equal((await enviarDecision(entrada)).estado, "aprobado");
  assert.deepEqual(pedidos[0], {
    url: "http://agente:4001/api/hallazgos/a%2F..%2Fb/decision",
    metodo: "POST",
    auth: "Bearer jwt",
    cuerpo: { accion: "aprobar" },
  });

  responder(409, error("estado_invalido", "No se puede aprobar H-031: ya está rechazado"));
  await assert.rejects(enviarDecision(entrada), { name: "ErrorDecision", message: "No se puede aprobar H-031: ya está rechazado." });
  responder(401, error("sin_sesion", "x"));
  await assert.rejects(enviarDecision(entrada), /sesión venció/);

  // Sin respuesta clara no se afirma que falló: pudo quedar guardada.
  responder(502, "<html>");
  await assert.rejects(enviarDecision(entrada), { message: SIN_RESPUESTA });
  globalThis.fetch = (async () => Promise.reject(new TypeError("red"))) as typeof fetch;
  await assert.rejects(enviarDecision(entrada), { message: SIN_RESPUESTA });
});
