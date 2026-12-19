import assert from "node:assert/strict";
import { test } from "node:test";
import { explicarFaltaObra } from "../src/lib/falta-obra.ts";

const base = { fallo: false, proyectos: [] as string[], puedeCrear: true };

test("sin proyectos: lo dice y lleva a crear el primero", () => {
  const f = explicarFaltaObra(base);
  assert.equal(f.titulo, "Todavía no tienes proyectos");
  assert.deepEqual(f.accion, { ruta: "/proyectos", texto: "Crear proyecto" });
});

test("con proyecto y sin construcciones: nombra el proyecto y lleva a agregar una", () => {
  const f = explicarFaltaObra({ ...base, proyectos: ["Condominio Norte"] });
  assert.match(f.titulo, /^Condominio Norte todavía no tiene construcciones$/);
  assert.deepEqual(f.accion, { ruta: "/proyectos", texto: "Agregar construcción" });
  assert.match(explicarFaltaObra({ ...base, proyectos: ["A", "B"] }).titulo, /^Tus proyectos/);
});

test("quien no puede crear no recibe un botón que no le sirve", () => {
  for (const proyectos of [[], ["Condominio Norte"]]) {
    const f = explicarFaltaObra({ ...base, proyectos, puedeCrear: false });
    assert.equal(f.accion, null);
    assert.match(f.detalle, /jefa de obra/);
  }
});

test("si falló la lectura no dice que no hay nada: ofrece reintentar", () => {
  for (const puedeCrear of [true, false]) {
    const f = explicarFaltaObra({ ...base, fallo: true, puedeCrear });
    assert.equal(f.accion, "reintentar");
    assert.doesNotMatch(f.titulo, /todavía no/i);
  }
});
