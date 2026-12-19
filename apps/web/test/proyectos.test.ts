import assert from "node:assert/strict";
import { test } from "node:test";
import { armar } from "../src/lib/proyectos/cartera.ts";

const proyecto = (id: string, nombre: string) => ({ id, empresa_id: "emp-a", nombre, ubicacion: null, descripcion: null });

test("cada proyecto trae sus construcciones con los hallazgos abiertos por color", () => {
  const cartera = armar(
    [proyecto("p1", "Condominio Los Aromos"), proyecto("p2", "Plaza Maipú")],
    [
      { id: "o1", nombre: "Edificio Los Aromos", proyecto_id: "p1" },
      { id: "o2", nombre: "Torre B", proyecto_id: "p1" },
      { id: "o3", nombre: "Edificio Plaza Maipú", proyecto_id: "p2" },
    ],
    [
      { obra_id: "o1", prioridad: "rojo" },
      { obra_id: "o1", prioridad: "amarillo" },
      { obra_id: "o1", prioridad: "amarillo" },
      { obra_id: "o3", prioridad: "verde" },
    ],
  );
  assert.deepEqual(
    cartera.proyectos.map((p) => [p.nombre, p.construcciones.map((o) => [o.nombre, o.abiertos])]),
    [
      ["Condominio Los Aromos", [["Edificio Los Aromos", { rojo: 1, amarillo: 2, verde: 0 }], ["Torre B", { rojo: 0, amarillo: 0, verde: 0 }]]],
      ["Plaza Maipú", [["Edificio Plaza Maipú", { rojo: 0, amarillo: 0, verde: 1 }]]],
    ],
  );
  assert.deepEqual(cartera.sueltas, []);
});

test("las obras sin proyecto, o con uno que no se ve, quedan aparte", () => {
  const cartera = armar(
    [proyecto("p1", "Condominio")],
    [
      { id: "o1", nombre: "Vieja", proyecto_id: null },
      { id: "o2", nombre: "De otro", proyecto_id: "p9" },
    ],
    [],
  );
  assert.deepEqual(cartera.proyectos[0]!.construcciones, []);
  assert.deepEqual(cartera.sueltas.map((o) => o.nombre), ["Vieja", "De otro"]);
});
