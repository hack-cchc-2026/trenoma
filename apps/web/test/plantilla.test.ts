import assert from "node:assert/strict";
import { test } from "node:test";
import { armarPlantilla, EntradaCuadrilla, EntradaTrabajador, explicarErrorPlantilla, filtrarPlantilla } from "../src/lib/plantilla/reglas.ts";

const cuadrillas = [
  { id: "c2", nombre: "Cuadrilla Sanitaria 1", especialidad: "sanitaria" as const },
  { id: "c1", nombre: "Cuadrilla Eléctrica", especialidad: "electrica" as const },
  { id: "c3", nombre: "Cuadrilla Clima", especialidad: "clima" as const },
];
const trabajadores = [
  { id: "t1", nombre: "M. Rojas", cuadrilla_id: "c2", disponible: true },
  { id: "t2", nombre: "L. Vega", cuadrilla_id: "c1", disponible: true },
  { id: "t3", nombre: "C. Núñez", cuadrilla_id: "c1", disponible: false },
  { id: "t4", nombre: "Otro", cuadrilla_id: "c-de-otra-obra", disponible: true },
];

test("cada cuadrilla trae a su gente por nombre, y no entra quien es de otra cuadrilla", () => {
  const p = armarPlantilla(cuadrillas, trabajadores);
  assert.deepEqual(
    p.cuadrillas.map((c) => [c.nombre, c.trabajadores.map((t) => t.nombre)]),
    [
      ["Cuadrilla Clima", []],
      ["Cuadrilla Eléctrica", ["C. Núñez", "L. Vega"]],
      ["Cuadrilla Sanitaria 1", ["M. Rojas"]],
    ],
  );
  assert.equal(p.total, 3);
  assert.equal(p.disponibles, 2);
});

test("la búsqueda ignora tildes y mayúsculas, y busca por trabajador, cuadrilla o especialidad", () => {
  const p = armarPlantilla(cuadrillas, trabajadores);
  assert.deepEqual(filtrarPlantilla(p, "nunez", false).map((c) => [c.id, c.trabajadores.map((t) => t.id)]), [["c1", ["t3"]]]);
  assert.deepEqual(filtrarPlantilla(p, "ELECTRICA", false).map((c) => [c.id, c.trabajadores.map((t) => t.id)]), [["c1", ["t3", "t2"]]]);
  // Una cuadrilla vacía aparece si se la busca por nombre, para poder editarla.
  assert.deepEqual(filtrarPlantilla(p, "clima", false).map((c) => c.id), ["c3"]);
  assert.equal(filtrarPlantilla(p, "", false).length, 3);
});

test("solo disponibles esconde a quien no está y a las cuadrillas que quedan sin nadie", () => {
  const p = armarPlantilla(cuadrillas, trabajadores);
  assert.deepEqual(filtrarPlantilla(p, "", true).map((c) => [c.id, c.trabajadores.map((t) => t.id)]), [["c1", ["t2"]], ["c2", ["t1"]]]);
  assert.deepEqual(filtrarPlantilla(p, "núñez", true), []);
});

test("las entradas piden nombre y no aceptan campos de más (como empresa_id)", () => {
  assert.equal(EntradaTrabajador.safeParse({ nombre: "  J. Reyes ", cuadrilla_id: "c1", disponible: true }).data?.nombre, "J. Reyes");
  assert.equal(EntradaTrabajador.safeParse({ nombre: "J", cuadrilla_id: "c1", disponible: true }).success, false);
  assert.equal(EntradaTrabajador.safeParse({ nombre: "J. Reyes", cuadrilla_id: "", disponible: true }).success, false);
  assert.equal(EntradaTrabajador.safeParse({ nombre: "J. Reyes", cuadrilla_id: "c1", disponible: true, empresa_id: "otra" }).success, false);
  assert.equal(EntradaCuadrilla.safeParse({ nombre: "Cuadrilla Gas", especialidad: "gas" }).success, false);
  assert.equal(EntradaCuadrilla.safeParse({ nombre: "Cuadrilla Clima 2", especialidad: "clima" }).success, true);
});

test("los errores de la base se explican en palabras de obra", () => {
  assert.match(explicarErrorPlantilla("23503", "trabajador")!, /no disponible/);
  assert.match(explicarErrorPlantilla("42501", "cuadrilla")!, /jefa de obra/);
  assert.equal(explicarErrorPlantilla("XX000", "cuadrilla"), null);
});
