import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import * as ej from "./ejemplos.ts";
import * as C from "./index.ts";

test("los ejemplos cumplen los contratos", () => {
  C.Empresa.parse(ej.empresa);
  C.Obra.parse(ej.obra);
  for (const p of ej.proyectos) C.Proyecto.parse(p);
  for (const o of ej.obras) assert.ok(ej.proyectos.some((p) => p.id === C.Obra.parse(o).proyecto_id));
  z.record(C.Rol, C.Token).parse(ej.usuarios);
  z.array(C.Partida).parse(ej.partidas);
  z.array(C.Cuadrilla).parse(ej.cuadrillas);
  C.Plano.parse(ej.plano);
  C.API.listarHallazgos.salida.parse(ej.hallazgos);
  C.API.listarRegistro.salida.parse(ej.registro);
  C.API.generarPlano.entrada.parse({ obra_id: ej.obra.id, recintos: ej.filasRecintos });
});

test("hay un hallazgo por cada estado y prioridad", () => {
  assert.deepEqual(new Set(ej.hallazgos.map((h) => h.estado)), new Set(C.EstadoHallazgo.options));
  assert.deepEqual(new Set(ej.hallazgos.map((h) => h.prioridad)), new Set(C.Prioridad.options));
  assert.deepEqual(ej.plano.capas.map((c) => c.id), C.CapaPlanoId.options);
});

test("los ids no se repiten", () => {
  const elementos = ej.plano.capas.flatMap((c) => c.elementos);
  for (const lista of [ej.hallazgos, ej.registro, ej.partidas, ej.cuadrillas, ej.plano.recintos, elementos]) {
    assert.equal(new Set(lista.map((x) => x.id)).size, lista.length);
  }
});

test("todo el plano cae dentro de sus límites y cada marcador dentro de su recinto", () => {
  const { ancho, largo, niveles, recintos, capas } = ej.plano;
  const dentro = (p: C.Punto, x1: number, y1: number, x2: number, y2: number) =>
    p.x >= x1 - 1e-9 && p.x <= x2 + 1e-9 && p.y >= y1 - 1e-9 && p.y <= y2 + 1e-9;
  for (const e of capas.flatMap((c) => c.elementos)) {
    assert.ok(e.puntos.every((p) => dentro(p, 0, 0, ancho, largo)), e.id);
    const nivel = niveles.find((n) => n.numero === e.nivel)!;
    assert.ok(e.base + (e.forma === "poligono" ? e.altura : 0) <= nivel.altura, e.id);
  }
  for (const { codigo, zona } of ej.hallazgos) {
    if (!zona?.punto) continue;
    const r = recintos.find((x) => x.id === zona.recinto_id)!;
    const xs = r.poligono.map((p) => p.x);
    const ys = r.poligono.map((p) => p.y);
    assert.ok(dentro(zona.punto, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)), codigo);
  }
});

test("la cuadrilla es de la especialidad de la partida", () => {
  for (const h of ej.hallazgos) {
    const a = h.asignacion ?? h.asignacion_propuesta;
    if (!a || !h.partida) continue;
    const cuadrilla = ej.cuadrillas.find((c) => c.id === a.cuadrilla.id)!;
    const partida = ej.partidas.find((p) => p.id === h.partida!.id)!;
    assert.equal(cuadrilla.especialidad, partida.especialidad, h.codigo);
  }
});

test("el registro cuenta la misma historia que los hallazgos", () => {
  const cuando = (id: string, accion: string) =>
    ej.registro.find((r) => r.hallazgo_id === id && r.accion === accion)?.cuando ?? null;
  for (const h of ej.hallazgos) {
    assert.equal(cuando(h.id, "proponer"), h.creado_en, h.codigo);
    assert.equal(cuando(h.id, "aprobar") ?? cuando(h.id, "cambiar"), h.aprobado_en, h.codigo);
    assert.equal(cuando(h.id, "cerrar"), h.cerrado_en, h.codigo);
    assert.equal(cuando(h.id, "rechazar") !== null, h.estado === "rechazado", h.codigo);
  }
  for (const lista of [ej.registro.map((r) => r.cuando), ej.hallazgos.map((h) => h.creado_en)]) {
    assert.deepEqual(lista, [...lista].sort().reverse());
  }
});
