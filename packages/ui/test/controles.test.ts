import assert from "node:assert/strict";
import { test } from "node:test";
import { diaSemana, esFecha, fechaLarga, hoy, irAMes, semanas, sumarDias, sumarMeses } from "../src/lib/fecha.ts";
import { alEscribir, mover, sugerir } from "../src/lib/lista.ts";

test("las flechas saltan lo que no se puede elegir y no se salen de la lista", () => {
  const apagadas = [true, false, true, false];
  assert.equal(mover(apagadas, -1, 1), 1);
  assert.equal(mover(apagadas, 1, 1), 3);
  assert.equal(mover(apagadas, 3, 1), 3);
  assert.equal(mover(apagadas, 1, -1), 1);
  assert.equal(mover(apagadas, 4, -1), 3);
});

test("al escribir busca sin tildes, y repetir la letra pasa a la siguiente", () => {
  const roles = ["Jefa de obra", "Capataz", "Óscar", "Contratista"];
  const todas = roles.map(() => false);
  assert.equal(alEscribir(roles, todas, "os", 0), 2);
  assert.equal(alEscribir(roles, todas, "c", -1), 1);
  assert.equal(alEscribir(roles, todas, "c", 1), 3);
  assert.equal(alEscribir(roles, todas, "cc", 3), 1);
  assert.equal(alEscribir(roles, todas, "co", 1), 3);
  assert.equal(alEscribir(roles, todas, "z", 0), -1);
  assert.equal(alEscribir(roles, [false, true, false, false], "c", -1), 3);
});

test("las sugerencias se filtran, pero con una ya elegida se ven todas", () => {
  const carpetas = ["General", "Contratos", "Planos", "General"];
  assert.deepEqual(sugerir(carpetas, "plan"), ["Planos"]);
  assert.deepEqual(sugerir(carpetas, "general"), ["General", "Contratos", "Planos"]);
  assert.deepEqual(sugerir(carpetas, "otra"), []);
});

test("el calendario parte en lunes y trae el mes completo", () => {
  const dic = semanas("2026-12-19");
  assert.equal(dic[0]![0], "2026-11-30");
  assert.equal(dic.at(-1)!.at(-1), "2027-01-03");
  assert.equal(semanas("2027-02-10").length, 4); // Febrero de 2027 parte en lunes y tiene 28 días.
  assert.ok(semanas("2026-08-31").at(-1)!.includes("2026-08-31"));
  for (const s of dic) assert.equal(diaSemana(s[0]!), 0);
});

test("cambiar de mes no se pasa al siguiente si el día no existe", () => {
  assert.equal(sumarMeses("2026-01-31", 1), "2026-02-28");
  assert.equal(sumarMeses("2026-01-15", -1), "2025-12-15");
  assert.equal(sumarMeses("2026-12-15", 1), "2027-01-15");
  assert.equal(sumarMeses("2024-02-29", 12), "2025-02-28");
  assert.equal(irAMes("2026-12-31", 2024, 2), "2024-02-29");
  assert.equal(sumarDias("2026-12-31", 1), "2027-01-01");
});

test("reconoce fechas reales y las escribe completas", () => {
  assert.equal(esFecha("2026-12-19"), true);
  for (const mala of ["", "2026-02-30", "19-12-2026", "2026-13-01"]) assert.equal(esFecha(mala), false, mala);
  assert.equal(fechaLarga("2026-03-05"), "5 de marzo de 2026");
  // De noche en Chile ya es mañana en UTC: vale el día del equipo.
  assert.equal(hoy(new Date(2026, 11, 19, 23, 30)), "2026-12-19");
});
