import { hallazgos, plano } from "@trenoma/contracts/ejemplos";
import assert from "node:assert/strict";
import { test } from "node:test";
import { hallazgosDelNivel } from "../src/lib/plano/geometria.ts";
import {
  contarPorPrioridad,
  diaEnChile,
  etiquetaServicio,
  filtrarPorSemaforo,
  horaDelReporte,
  listaDelDia,
  nivelDelHallazgo,
  nivelDeServicio,
  resumenDelDia,
  sumarDias,
} from "../src/lib/plano/semaforo.ts";

// Sábado 19 de diciembre de 2026, 08:00 en Chile (UTC-3).
const SABADO = new Date("2026-12-19T08:00:00-03:00");
const base = hallazgos[0]!;
const con = (cambios: Partial<typeof base>) => ({ ...base, ...cambios });

test("el día se cuenta en hora de Chile, no en UTC", () => {
  // 22:30 del viernes en Chile ya es sábado en UTC.
  assert.equal(diaEnChile("2026-12-18T22:30:00-03:00"), "2026-12-18");
  assert.equal(sumarDias("2026-12-28", 7), "2027-01-04");
});

test("nivel de servicio igual que la base: rojo al terminar el día, amarillo 7 días y verde 30 después", () => {
  const viernes = "2026-12-18T09:00:00-03:00";
  const rojoAyer = nivelDeServicio(con({ prioridad: "rojo", creado_en: viernes }), SABADO);
  assert.equal(rojoAyer.vence.toISOString(), new Date("2026-12-19T00:00:00-03:00").toISOString());
  assert.deepEqual([rojoAyer.vencido, rojoAyer.faltan, rojoAyer.texto], [true, -1, "Venció ayer"]);
  assert.equal(etiquetaServicio(rojoAyer), "Vencido · venció ayer");

  const rojoHoy = nivelDeServicio(con({ prioridad: "rojo", creado_en: "2026-12-19T07:10:00-03:00" }), SABADO);
  assert.deepEqual([rojoHoy.vencido, rojoHoy.porVencer, rojoHoy.texto], [false, false, "Vence hoy"]);
  // A las 22:30 al rojo de hoy le quedan menos de 2 horas.
  const tarde = nivelDeServicio(con({ prioridad: "rojo", creado_en: "2026-12-19T07:10:00-03:00" }), new Date("2026-12-19T22:30:00-03:00"));
  assert.equal(etiquetaServicio(tarde), "Por vencer · vence hoy");

  const amarillo = nivelDeServicio(con({ prioridad: "amarillo", creado_en: viernes }), SABADO);
  assert.equal(amarillo.vence.toISOString(), new Date("2026-12-25T09:00:00-03:00").toISOString());
  assert.equal(amarillo.texto, "Vence en 6 días");
  const amarilloUltimoDia = nivelDeServicio(con({ prioridad: "amarillo", creado_en: "2026-12-12T10:00:00-03:00" }), SABADO);
  assert.equal(etiquetaServicio(amarilloUltimoDia), "Por vencer · vence hoy");
  assert.equal(nivelDeServicio(con({ prioridad: "amarillo", creado_en: "2026-12-10T10:00:00-03:00" }), SABADO).texto, "Venció hace 2 días");

  assert.equal(nivelDeServicio(con({ prioridad: "verde", creado_en: viernes }), SABADO).vence.toISOString(), new Date("2027-01-17T09:00:00-03:00").toISOString());
});

test("en invierno Chile está en UTC-4 y el rojo vence a medianoche de allá", () => {
  const julio = nivelDeServicio(con({ prioridad: "rojo", creado_en: "2026-07-10T15:00:00-04:00" }), new Date("2026-07-10T16:00:00-04:00"));
  assert.equal(julio.vence.toISOString(), new Date("2026-07-11T00:00:00-04:00").toISOString());
});

test("la lista del día deja solo los abiertos, por prioridad y luego el más antiguo primero", () => {
  const lista = listaDelDia(hallazgos, SABADO);
  assert.ok(lista.every((i) => ["propuesto", "aprobado", "modificado"].includes(i.hallazgo.estado)));
  assert.equal(lista.length, hallazgos.filter((h) => ["propuesto", "aprobado", "modificado"].includes(h.estado)).length);
  const peso = { rojo: 3, amarillo: 2, verde: 1 };
  for (let i = 1; i < lista.length; i++) {
    const a = lista[i - 1]!.hallazgo;
    const b = lista[i]!.hallazgo;
    assert.ok(peso[a.prioridad] > peso[b.prioridad] || (a.prioridad === b.prioridad && a.creado_en <= b.creado_en), `${a.codigo} antes de ${b.codigo}`);
  }
  assert.equal(lista[0]!.hallazgo.prioridad, "rojo");
});

test("dentro de un color, el más antiguo va primero aunque llegue después", () => {
  const nuevo = con({ id: "n", codigo: "H-900", prioridad: "rojo", estado: "propuesto", creado_en: "2026-12-19T07:00:00-03:00" });
  const viejo = con({ id: "v", codigo: "H-800", prioridad: "rojo", estado: "propuesto", creado_en: "2026-12-17T07:00:00-03:00" });
  const verde = con({ id: "g", codigo: "H-700", prioridad: "verde", estado: "propuesto", creado_en: "2026-12-01T07:00:00-03:00" });
  assert.deepEqual(listaDelDia([verde, nuevo, viejo], SABADO).map((i) => i.hallazgo.id), ["v", "n", "g"]);
});

test("resumen y conteo por color cuentan solo abiertos", () => {
  const resumen = resumenDelDia(listaDelDia(hallazgos, SABADO));
  assert.deepEqual(resumen.porPrioridad, contarPorPrioridad(hallazgos));
  assert.equal(resumen.abiertos, resumen.porPrioridad.rojo + resumen.porPrioridad.amarillo + resumen.porPrioridad.verde);
  // Los ejemplos son del 17 y 18: el rojo abierto ya venció el sábado.
  assert.ok(resumen.vencidos >= 1);
  assert.equal(contarPorPrioridad([con({ prioridad: "rojo", estado: "cerrado" })]).rojo, 0);
});

test("el filtro por color quita del plano los apagados, igual para 2D y 3D", () => {
  const sinRojos = filtrarPorSemaforo(hallazgos, { rojo: false, amarillo: true, verde: true });
  assert.ok(sinRojos.every((h) => h.prioridad !== "rojo"));
  for (const n of plano.niveles) {
    const { marcadores } = hallazgosDelNivel(plano, sinRojos, n.numero);
    assert.ok(marcadores.every((m) => m.hallazgo.prioridad !== "rojo"));
  }
  assert.equal(filtrarPorSemaforo(hallazgos, { rojo: true, amarillo: true, verde: true }).length, hallazgos.length);
});

test("ubica el piso de cada hallazgo por id o por código de recinto", () => {
  for (const h of hallazgos.filter((x) => x.zona)) {
    assert.equal(nivelDelHallazgo(plano, h), h.zona!.nivel, h.codigo);
    const conIdDeBase = con({ zona: { ...h.zona!, recinto_id: "id-de-la-base" } });
    assert.equal(nivelDelHallazgo(plano, conIdDeBase), h.zona!.nivel);
  }
  assert.equal(nivelDelHallazgo(plano, con({ zona: null })), null);
});

test("hora del reporte: hoy solo la hora, ayer y antes con el día", () => {
  assert.equal(horaDelReporte("2026-12-19T07:05:00-03:00", SABADO), "07:05");
  assert.equal(horaDelReporte("2026-12-18T17:10:00-03:00", SABADO), "ayer 17:10");
  assert.match(horaDelReporte("2026-12-16T09:00:00-03:00", SABADO), /^16 dic 09:00$/);
});
