import assert from "node:assert/strict";
import { test } from "node:test";
import { Hallazgo, Registro, type EntradaDecision } from "@trenoma/contracts";
import { cuadrillas, hallazgos, obra, usuarios } from "@trenoma/contracts/ejemplos";
import { respuestaEjemplo } from "../src/lib/chat/ejemplo.ts";
import { crearMemoria, guardarDecision, guardarPausa, guardarPropuesta, memoriaEjemplo } from "../src/lib/ejemplo/memoria.ts";
import { aplicarDecision, porRevisar } from "../src/lib/hallazgos/decidir.ts";

const ahora = "2026-12-19T09:42:00-03:00";
const jefa = usuarios.jefa_obra;

const reportar = (m: ReturnType<typeof crearMemoria>) => {
  const { hallazgo } = respuestaEjemplo({
    texto: "Falta la baranda en el pasillo P-301", fotoUrl: null, autor: usuarios.capataz, obraId: obra.id, ahora, numero: ++m.reportes,
  });
  guardarPropuesta(m, hallazgo);
  return hallazgo;
};
const decidir = (m: ReturnType<typeof crearMemoria>, h: Hallazgo, d: EntradaDecision) =>
  guardarDecision(m, h, aplicarDecision(h, d, { quien: { id: jefa.sub, nombre: jefa.nombre }, ahora, cuadrillas }), d, jefa, ahora);

test("modo de ejemplo: un reporte llega a Aprobar, y la decisión al plano y al registro", () => {
  const m = crearMemoria();
  const h = reportar(m);
  assert.ok(porRevisar([...m.hallazgos.values()]).some((x) => x.id === h.id));
  assert.equal(m.hallazgos.size, hallazgos.length + 1);

  decidir(m, h, { accion: "aprobar" });
  assert.equal(m.hallazgos.get(h.id)!.estado, "aprobado");
  assert.deepEqual(m.registro.slice(-2).map((r) => [r.quien.tipo, r.que]), [["agente", "propuso H-101"], ["persona", "aprobó H-101"]]);
  m.registro.forEach((r) => Registro.parse(r));
  assert.equal(new Set(m.registro.map((r) => r.id)).size, m.registro.length, "sin ids repetidos");
});

test("modo de ejemplo: el cambio queda con su detalle y su motivo, y la pausa una sola vez", () => {
  const m = crearMemoria();
  decidir(m, reportar(m), {
    accion: "cambiar", prioridad: "amarillo", motivo: " Ya está señalizado ",
    asignacion: { cuadrilla_id: cuadrillas[0]!.id, trabajador_id: null },
  });
  const ultimo = m.registro.at(-1)!;
  assert.equal(ultimo.que, "cambió H-101 de rojo a amarillo y la asignación");
  assert.equal(ultimo.por_que, "Ya está señalizado");

  const antes = m.registro.length;
  guardarPausa(m, false, jefa, ahora, "");
  guardarPausa(m, false, jefa, ahora);
  assert.equal(m.activo, false);
  assert.equal(m.registro.length, antes + 1);
  Registro.parse(m.registro.at(-1));
});

test("todas las rutas comparten la misma memoria de ejemplo", () => {
  assert.equal(memoriaEjemplo(), memoriaEjemplo());
  assert.notEqual(crearMemoria().hallazgos, memoriaEjemplo().hallazgos);
});
