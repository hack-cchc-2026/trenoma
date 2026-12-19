import { hallazgos, plano } from "@trenoma/contracts/ejemplos";
import assert from "node:assert/strict";
import { test } from "node:test";
import { marcoEjemplos, planosEjemplo } from "../src/ejemplos/planos.ts";
import {
  abiertosPorNivel,
  areaDibujo,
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
  assert.equal(planosEjemplo.length, 5);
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
  // H-031 (rojo, propuesto) está en P-201; H-027 (rojo) está cerrado y no cuenta.
  assert.equal(nivelInicial(plano, hallazgos), 2);
  assert.equal(nivelInicial(plano, []), 1, "sin hallazgos: el Piso 1");
  const medidas = planosEjemplo.find((p) => p.id === "medidas")!.plano;
  assert.equal(nivelInicial(medidas), 1);
});

test("hallazgos del nivel: solo abiertos, al centro del recinto si no traen punto, y los sin zona aparte", () => {
  const { marcadores, sinUbicar } = hallazgosDelNivel(plano, hallazgos, 2);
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
  const { marcadores } = hallazgosDelNivel(plano, hallazgos, 2);
  assert.equal(semaforoPorRecinto(marcadores).get("rec-p-201"), "rojo");
});

test("hallazgo con el id de recinto de la base: se ubica por código y pinta el recinto del plano", () => {
  // La base usa sus propios ids de recinto; el plano generado desde la planilla usa rec-<codigo>.
  const base = hallazgos.find((h) => h.codigo === "H-031")!;
  const deLaBase = { ...base, zona: { ...base.zona!, recinto_id: "aaaaaaaa-0000-4000-8000-000000000515", punto: null } };
  const { marcadores, sinUbicar } = hallazgosDelNivel(plano, [deLaBase], 2);
  assert.equal(sinUbicar.length, 0);
  assert.equal(marcadores[0]!.recinto.id, "rec-p-201");
  assert.deepEqual(marcadores[0]!.punto, centroide(marcadores[0]!.recinto.poligono));
  assert.equal(semaforoPorRecinto(marcadores).get("rec-p-201"), base.prioridad);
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

test("en el plano de solo m² cada piso tiene su tamaño real y parten en la misma esquina", () => {
  const p = planosEjemplo.find((e) => e.id === "solo-m2")!.plano;
  const caja = (nivel: number) => {
    const pts = p.recintos.filter((r) => r.nivel === nivel).flatMap((r) => r.poligono);
    const xs = pts.map((q) => q.x);
    const ys = pts.map((q) => q.y);
    return { x: Math.min(...xs), y: Math.min(...ys), ancho: Math.max(...xs) - Math.min(...xs), largo: Math.max(...ys) - Math.min(...ys) };
  };
  const sub = caja(-1);
  const piso1 = caja(1);
  // 175 m² y 106 m²: el piso 1 se ve más chico porque es más chico.
  assert.ok(Math.abs(sub.ancho * sub.largo - 175) < 0.5 && Math.abs(piso1.ancho * piso1.largo - 106) < 0.5);
  assert.ok(piso1.ancho < sub.ancho && piso1.largo < sub.largo);
  assert.deepEqual([piso1.x, piso1.y], [sub.x, sub.y]);
});

test("con el marco de los ejemplos, todos los planos se dibujan a la misma escala y centrados", () => {
  const areas = planosEjemplo.map((e) => areaDibujo(e.plano, marcoEjemplos));
  for (const a of areas) assert.deepEqual([a.ancho, a.largo], [marcoEjemplos.ancho, marcoEjemplos.largo]);
  // El más grande llena el marco; los más chicos quedan al centro, con holgura igual a cada lado.
  const [grande, chico] = [...planosEjemplo].sort((a, b) => b.plano.ancho - a.plano.ancho).map((e) => e.plano);
  assert.equal(areaDibujo(grande!, marcoEjemplos).dx, 0);
  const a = areaDibujo(chico!, marcoEjemplos);
  assert.ok(Math.abs(a.dx * 2 + chico!.ancho - marcoEjemplos.ancho) < 1e-9);
  // Sin marco, el área es el plano justo (obra real: un solo plano).
  assert.deepEqual(areaDibujo(grande!), { ancho: grande!.ancho, largo: grande!.largo, dx: 0, dy: 0 });
});
