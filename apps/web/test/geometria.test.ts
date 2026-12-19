import { hallazgos, plano } from "@trenoma/contracts/ejemplos";
import assert from "node:assert/strict";
import { test } from "node:test";
import { planosEjemplo } from "../src/ejemplos/planos.ts";
import {
  abiertosPorNivel,
  centroide,
  contarElementos,
  formatoM2,
  hallazgosDelNivel,
  largoEscala,
  masUrgente,
  nivelesOrdenados,
  nivelInicial,
  puntosSvg,
  semaforoPorRecinto,
} from "../src/lib/plano/geometria.ts";

test("los planos de ejemplo cumplen el contrato y traen recintos en cada piso", () => {
  assert.equal(planosEjemplo.length, 3);
  for (const { plano: p } of planosEjemplo) {
    for (const n of p.niveles) assert.ok(p.recintos.some((r) => r.nivel === n.numero), `${p.id} sin recintos en ${n.nombre}`);
  }
});

test("centroide de un rectángulo y de un polígono degenerado", () => {
  assert.deepEqual(centroide([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 2 }, { x: 0, y: 2 }]), { x: 2, y: 1 });
  assert.deepEqual(centroide([{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 4, y: 0 }]), { x: 2, y: 0 });
});

test("puntosSvg escala y redondea", () => {
  assert.equal(puntosSvg([{ x: 0.1, y: 1.234 }, { x: 2, y: 0 }], 50), "5,61.7 100,0");
});

test("niveles de arriba hacia abajo, con subterráneo al final", () => {
  const soloM2 = planosEjemplo.find((p) => p.id === "solo-m2")!.plano;
  assert.deepEqual(nivelesOrdenados(soloM2).map((n) => n.numero), [1, -1]);
});

test("abre en el piso del hallazgo abierto más urgente", () => {
  // H-031 (rojo, propuesto) está en P-301; H-027 (rojo) está cerrado y no cuenta.
  assert.equal(nivelInicial(plano, hallazgos), 3);
  assert.equal(nivelInicial(plano, []), 2, "sin hallazgos y sin Piso 1: el primero del plano");
  const medidas = planosEjemplo.find((p) => p.id === "medidas")!.plano;
  assert.equal(nivelInicial(medidas), 1);
});

test("hallazgos del nivel: solo abiertos, al centro del recinto si no traen punto, y los sin zona aparte", () => {
  const { marcadores, sinUbicar } = hallazgosDelNivel(plano, hallazgos, 3);
  const codigos = marcadores.map((m) => m.hallazgo.codigo);
  assert.ok(codigos.includes("H-031"));
  assert.ok(!codigos.some((c) => hallazgos.find((h) => h.codigo === c)!.estado === "rechazado"));
  assert.equal(marcadores.at(-1)!.hallazgo.prioridad, "rojo", "el rojo se dibuja encima");
  assert.deepEqual(sinUbicar.map((h) => h.codigo), ["H-032"]);

  const sinPunto = marcadores.find((m) => m.hallazgo.zona!.punto === null);
  if (sinPunto) {
    const recinto = plano.recintos.find((r) => r.id === sinPunto.hallazgo.zona!.recinto_id)!;
    assert.deepEqual(sinPunto.punto, centroide(recinto.poligono));
  }
});

test("semáforo por zona toma la prioridad más urgente", () => {
  assert.equal(masUrgente(["verde", "rojo", "amarillo"]), "rojo");
  assert.equal(masUrgente([]), null);
  const { marcadores } = hallazgosDelNivel(plano, hallazgos, 3);
  assert.equal(semaforoPorRecinto(marcadores).get("rec-p-301"), "rojo");
});

test("hallazgo con el id de recinto de la base: se ubica por código y pinta el recinto del plano", () => {
  // La base usa sus propios ids de recinto; el plano generado desde la planilla usa rec-<codigo>.
  const base = hallazgos.find((h) => h.codigo === "H-031")!;
  const deLaBase = { ...base, zona: { ...base.zona!, recinto_id: "aaaaaaaa-0000-4000-8000-000000000515", punto: null } };
  const { marcadores, sinUbicar } = hallazgosDelNivel(plano, [deLaBase], 3);
  assert.equal(sinUbicar.length, 0);
  assert.equal(marcadores[0]!.recinto.id, "rec-p-301");
  assert.deepEqual(marcadores[0]!.punto, centroide(marcadores[0]!.recinto.poligono));
  assert.equal(semaforoPorRecinto(marcadores).get("rec-p-301"), base.prioridad);
});

test("conteos por nivel y por capa", () => {
  const porNivel = abiertosPorNivel(plano, hallazgos);
  assert.equal([...porNivel.values()].reduce((a, b) => a + b, 0), hallazgos.filter((h) => h.zona && ["propuesto", "aprobado", "modificado"].includes(h.estado)).length);
  const cuenta = contarElementos(plano, 2);
  assert.ok(cuenta.arquitectura > 0 && cuenta.electrica > 0 && cuenta.sanitaria > 0 && cuenta.clima > 0);
  const medidas = planosEjemplo.find((p) => p.id === "medidas")!.plano;
  assert.equal(contarElementos(medidas, 1).electrica, 0);
});

test("barra de escala redonda y m² con coma", () => {
  assert.equal(largoEscala(14), 2);
  assert.equal(largoEscala(12.2), 2);
  assert.equal(largoEscala(60), 10);
  assert.equal(largoEscala(4), 0.5);
  assert.equal(formatoM2(12.5), "12,5 m²");
});
