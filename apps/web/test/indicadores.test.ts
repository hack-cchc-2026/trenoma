import { Hallazgo } from "@trenoma/contracts";
import { hallazgos as ejemplos } from "@trenoma/contracts/ejemplos";
import assert from "node:assert/strict";
import { test } from "node:test";
import { hallazgosObraEnMarcha } from "../src/ejemplos/obra-en-marcha.ts";
import { calcularIndicadores, duracion, mediana, nombrePiso, porcentaje, servicioDe } from "../src/lib/indicadores/calculo.ts";

// Sábado 19 de diciembre de 2026, 08:00 en Chile (UTC-3).
const SABADO = new Date("2026-12-19T08:00:00-03:00");
const base = ejemplos.find((h) => h.estado === "cerrado")!;
const con = (cambios: Partial<Hallazgo>): Hallazgo => ({ ...base, ...cambios });

test("nivel de servicio igual que la columna servicio de la base (0006)", () => {
  // Rojo reportado el viernes 09:00: vence a las 00:00 del sábado.
  const rojo = { prioridad: "rojo" as const, creado_en: "2026-12-18T09:00:00-03:00" };
  assert.equal(servicioDe({ ...rojo, estado: "cerrado", cerrado_en: "2026-12-18T23:59:00-03:00" }, SABADO), "cumplido");
  assert.equal(servicioDe({ ...rojo, estado: "cerrado", cerrado_en: "2026-12-19T00:01:00-03:00" }, SABADO), "atrasado");
  assert.equal(servicioDe({ ...rojo, estado: "aprobado", cerrado_en: null }, SABADO), "vencido");
  assert.equal(servicioDe({ ...rojo, estado: "rechazado", cerrado_en: null }, SABADO), null);
  // Rojo de hoy a las 07:00: a las 08:00 está a tiempo; a las 22:30 le quedan menos de 2 horas.
  const hoy = { prioridad: "rojo" as const, estado: "propuesto" as const, creado_en: "2026-12-19T07:00:00-03:00", cerrado_en: null };
  assert.equal(servicioDe(hoy, SABADO), "a_tiempo");
  assert.equal(servicioDe(hoy, new Date("2026-12-19T22:30:00-03:00")), "por_vencer");
  // Amarillo: 7 días exactos; por vencer el último día.
  const amarillo = { prioridad: "amarillo" as const, estado: "aprobado" as const, creado_en: "2026-12-12T10:00:00-03:00", cerrado_en: null };
  assert.equal(servicioDe(amarillo, SABADO), "por_vencer");
  assert.equal(servicioDe(amarillo, new Date("2026-12-19T10:01:00-03:00")), "vencido");
});

test("la obra en marcha cumple el contrato y trae lo que dice datos/demo/obra-en-marcha.sql", () => {
  const lista = hallazgosObraEnMarcha(SABADO);
  assert.equal(lista.length, 16);
  for (const h of lista) assert.ok(Hallazgo.safeParse(h).success, `${h.codigo} no cumple el contrato`);
  const servicio = Object.fromEntries(lista.map((h) => [h.codigo, servicioDe(h, SABADO)]));
  // "Cerrados: H-001, H-002 y H-003 a tiempo; H-004 y H-005 atrasados. Rechazado: H-006."
  assert.deepEqual(["H-001", "H-002", "H-003"].map((c) => servicio[c]), ["cumplido", "cumplido", "cumplido"]);
  assert.deepEqual(["H-004", "H-005"].map((c) => servicio[c]), ["atrasado", "atrasado"]);
  assert.equal(servicio["H-006"], null);
  // "H-007 (rojo, vencido), H-009 (vencido), H-010 (por vencer)".
  assert.equal(servicio["H-007"], "vencido");
  assert.equal(servicio["H-009"], "vencido");
  assert.equal(servicio["H-010"], "por_vencer");
  assert.equal(lista.find((h) => h.codigo === "H-015")!.zona, null);
});

test("cuenta por color: abiertos, por aprobar, vencidos, cerrados y rechazados", () => {
  const i = calcularIndicadores(hallazgosObraEnMarcha(SABADO), SABADO);
  assert.deepEqual(
    { total: i.total, abiertos: i.abiertos, porAprobar: i.porAprobar, vencidos: i.vencidos, cerrados: i.cerrados, rechazados: i.rechazados },
    { total: 16, abiertos: 10, porAprobar: 5, vencidos: 2, cerrados: 5, rechazados: 1 },
  );
  assert.deepEqual(
    i.porColor.map((c) => [c.prioridad, c.abiertos, c.cerrados, c.vencidos]),
    [
      ["rojo", 2, 2, 1],
      ["amarillo", 5, 2, 1],
      ["verde", 3, 1, 0],
    ],
  );
});

test("por zona: lo vencido y rojo primero, los rechazados no cuentan y lo sin ubicar va aparte", () => {
  const i = calcularIndicadores(hallazgosObraEnMarcha(SABADO), SABADO);
  assert.equal(i.zonas[0]!.codigo, "D-203-B"); // rojo vencido (H-007)
  assert.equal(i.zonas[1]!.codigo, "D-204-E"); // amarillo vencido (H-009) y un verde
  // D-203-D1 tiene un rechazado (H-006) y un propuesto (H-013): solo cuenta el segundo.
  const d203 = i.zonas.find((z) => z.codigo === "D-203-D1")!;
  assert.equal(d203.total, 1);
  const sinZona = i.zonas.find((z) => z.clave === "sin-zona")!;
  assert.equal(sinZona.nivel, null);
  assert.equal(sinZona.totalAbiertos, 1);
  assert.deepEqual(
    i.pisos.map((p) => [p.nivel, p.totalAbiertos, p.vencidos, p.recintos]),
    [
      [1, 4, 0, 6],
      [2, 5, 2, 5],
      [null, 1, 0, 0],
    ],
  );
});

test("tiempo de cierre: promedio y mediana por color, comparados con el plazo", () => {
  const i = calcularIndicadores(hallazgosObraEnMarcha(SABADO), SABADO);
  const rojo = i.cierre.find((c) => c.prioridad === "rojo")!;
  // H-002: 08:25 → 12:50 (4,4 h, a tiempo). H-005: 16:55 → 09:35 del otro día (16,7 h, atrasado).
  assert.equal(rojo.cerrados, 2);
  assert.equal(Math.round(rojo.medianaHoras! * 60), Math.round(((4 + 25 / 60 + 16 + 40 / 60) / 2) * 60));
  assert.deepEqual([rojo.aTiempo, rojo.atrasados], [1, 1]);
  const verde = i.cierre.find((c) => c.prioridad === "verde")!;
  assert.ok(verde.usoMedianoPlazo! < 0.1, "el enchufe se cerró en menos de 2 días de 30");
  assert.equal(i.cierreGeneral.cerrados, 5);
  assert.equal(i.cumplimiento.cumplidoPct, 3 / 5);
  assert.equal(i.cumplimiento.enPlazoPct, 8 / 10);
  assert.deepEqual(i.cumplimiento.porServicio, { a_tiempo: 7, por_vencer: 1, vencido: 2, cumplido: 3, atrasado: 2 });
});

test("sin hallazgos, o sin cerrados, no inventa cifras", () => {
  const vacio = calcularIndicadores([], SABADO);
  assert.equal(vacio.total, 0);
  assert.equal(vacio.cumplimiento.cumplidoPct, null);
  assert.equal(vacio.cumplimiento.enPlazoPct, null);
  assert.equal(vacio.cierreGeneral.medianaHoras, null);
  assert.deepEqual(vacio.zonas, []);
  const abierto = calcularIndicadores([con({ estado: "propuesto", asignacion: null, aprobado_por: null, aprobado_en: null, cerrado_en: null })], SABADO);
  assert.equal(abierto.cierre.every((c) => c.medianaHoras === null), true);
});

test("los ejemplos de contracts también dan cifras coherentes", () => {
  const i = calcularIndicadores(ejemplos, SABADO);
  assert.equal(i.abiertos + i.cerrados + i.rechazados, ejemplos.length);
  assert.equal(
    i.zonas.reduce((t, z) => t + z.total, 0),
    ejemplos.filter((h) => h.estado !== "rechazado").length,
  );
});

test("textos cortos para la pantalla", () => {
  assert.equal(mediana([5, 1, 3]), 3);
  assert.equal(mediana([4, 1, 3, 2]), 2.5);
  assert.equal(mediana([]), null);
  assert.equal(duracion(0.5), "30 min");
  assert.equal(duracion(4.4), "4,4 h");
  assert.equal(duracion(16.7), "17 h");
  assert.equal(duracion(24), "1 día");
  assert.equal(duracion(84), "3,5 días");
  assert.equal(duracion(null), "—");
  assert.equal(porcentaje(0.6), "60 %");
  assert.equal(porcentaje(null), "—");
  assert.equal(nombrePiso(3), "Piso 3");
  assert.equal(nombrePiso(-1), "Subterráneo 1");
  assert.equal(nombrePiso(null), "Sin ubicar");
});
