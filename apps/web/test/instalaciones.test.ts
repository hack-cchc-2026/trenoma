/** 3.25 · Instalaciones en el visor: dónde está cada una, qué hay en cada recinto y qué se ve tenue. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { planosEjemplo } from "../src/ejemplos/planos.ts";
import { escenaDelNivel } from "../src/lib/plano/escena3d.ts";
import { esEquipo, etiquetaInstalacion, formatoMetros, hayInstalaciones, instalacionesDelNivel, ubicacionesDelNivel } from "../src/lib/plano/instalaciones.ts";

const depto = planosEjemplo.find((p) => p.id === "instalaciones")!.plano;
const aromos = planosEjemplo.find((p) => p.id === "aromos")!.plano;
const recinto = (nombre: string) => depto.recintos.find((r) => r.nombre === nombre)!;
const todas = { arquitectura: true, estructura: true, electrica: true, sanitaria: true, clima: true, gas: true, hallazgos: true };

test("el depto de ejemplo trae cada instalación con su tipo y su recinto", () => {
  const ubic = ubicacionesDelNivel(depto, 1);
  assert.ok(ubic.size > 30);
  assert.ok([...ubic.values()].every((r) => r.length > 0));
  const banio = instalacionesDelNivel(depto, 1).get(recinto("Baño").id)!;
  const sanit = banio.find((s) => s.especialidad === "sanitaria")!;
  assert.deepEqual(sanit.equipos.map((e) => e.tipo).sort(), ["Ducha", "Lavamanos", "WC"]);
  assert.ok(sanit.redes.some((r) => r.tipo === "Agua fría" && r.metros > 0));
});

test("un plano sin tipos ni recintos guardados (Los Aromos) igual se ubica, con el tipo de su capa", () => {
  const nivel = aromos.niveles[0]!.numero;
  assert.equal(hayInstalaciones(aromos, nivel), true);
  const porRecinto = instalacionesDelNivel(aromos, nivel);
  assert.ok(porRecinto.size > 0);
  const tipos = new Set([...porRecinto.values()].flat().flatMap((s) => [...s.equipos.map((e) => e.tipo), ...s.redes.map((r) => r.tipo)]));
  assert.ok([...tipos].some((t) => ["Cañería", "Circuito eléctrico", "Ducto", "Equipo eléctrico", "Punto sanitario", "Equipo de clima"].includes(t)));
});

test("gas: su propia capa, con la red y sus artefactos en su recinto", () => {
  const cocina = instalacionesDelNivel(depto, 1).get(recinto("Cocina").id)!;
  const gas = cocina.find((s) => s.especialidad === "gas")!;
  assert.deepEqual(gas.equipos.map((e) => e.tipo).sort(), ["Cocina a gas", "Llave de gas"]);
  assert.ok(gas.redes.some((r) => r.tipo === "Gas natural" && r.metros > 0));
  // Con la capa gas apagada, el 3D no la dibuja.
  const sinGas = escenaDelNivel(depto, 1, { ...todas, gas: false }, [], new Map());
  assert.ok(!sinGas.solidos.some((s) => s.capa === "gas") && !sinGas.lineas.some((l) => l.capa === "gas"));
});

test("etiqueta, equipos y metros", () => {
  const capa = depto.capas.find((c) => c.id === "sanitaria")!;
  const wc = capa.elementos.find((e) => e.tipo === "WC")!;
  assert.equal(etiquetaInstalacion(depto, "sanitaria", wc, wc.recintos), "WC · Baño");
  assert.equal(esEquipo("sanitaria", wc), true);
  const cañeria = capa.elementos.find((e) => e.forma === "linea" && (e.recintos?.length ?? 0) === 2)!;
  assert.match(etiquetaInstalacion(depto, "sanitaria", cañeria, cañeria.recintos)!, / y /);
  assert.equal(etiquetaInstalacion(depto, "arquitectura", wc, []), null);
  assert.equal(formatoMetros(3.25), "3,3 m");
});

test("3D: con un recinto elegido, lo de otros recintos queda tenue y el elegido se marca", () => {
  const ubicaciones = ubicacionesDelNivel(depto, 1);
  const cocina = recinto("Cocina").id;
  const escena = escenaDelNivel(depto, 1, todas, [], new Map(), true, false, { recinto: cocina, ubicaciones });
  assert.equal(escena.zonas.find((z) => z.recinto.id === cocina)!.elegido, true);
  const wc = depto.capas.find((c) => c.id === "sanitaria")!.elementos.find((e) => e.tipo === "WC")!;
  const lavaplatos = depto.capas.find((c) => c.id === "sanitaria")!.elementos.find((e) => e.tipo === "Lavaplatos")!;
  assert.ok(escena.solidos.find((s) => s.id === wc.id)!.opacidad < 0.2);
  assert.ok(escena.solidos.find((s) => s.id === lavaplatos.id)!.opacidad > 0.8);
  // Sin elegir nada, nada queda tenue.
  const normal = escenaDelNivel(depto, 1, todas, [], new Map());
  assert.ok(normal.lineas.every((l) => l.opacidad === undefined));
});
