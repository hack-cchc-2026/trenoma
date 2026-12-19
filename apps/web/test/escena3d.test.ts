import { hallazgos, plano } from "@trenoma/contracts/ejemplos";
import { capa as color, plano3d, semaforo } from "@trenoma/ui/tokens";
import assert from "node:assert/strict";
import { test } from "node:test";
import { planosEjemplo } from "../src/ejemplos/planos.ts";
import { ALERO, aTres, centroPlano, encuadre, escalaMarcador, escenaDelNivel, GROSOR_LOSA, RADIO_LINEA, ultimoNivel } from "../src/lib/plano/escena3d.ts";
import { hallazgosDelNivel, nivelesDeAbajo, recintosDelNivel, semaforoPorRecinto } from "../src/lib/plano/geometria.ts";

const TODAS = { arquitectura: true, estructura: true, electrica: true, sanitaria: true, clima: true, gas: true, hallazgos: true };
const NINGUNA = { arquitectura: false, estructura: false, electrica: false, sanitaria: false, clima: false, gas: false, hallazgos: false };

function escena(p: typeof plano, nivel: number, capas = TODAS, lista = hallazgos) {
  const { marcadores } = hallazgosDelNivel(p, lista, nivel);
  return escenaDelNivel(p, nivel, capas, marcadores, semaforoPorRecinto(marcadores));
}

test("cada piso de los planos de ejemplo se extruye: losas por recinto y muros con altura", () => {
  for (const { id, plano: p } of planosEjemplo) {
    for (const n of p.niveles) {
      const e = escena(p, n.numero, TODAS, []);
      assert.equal(e.zonas.length, recintosDelNivel(p, n.numero).length, `${id} ${n.nombre}`);
      assert.ok(e.solidos.length > 0, `${id} ${n.nombre} sin muros`);
      for (const s of e.solidos) {
        assert.ok(s.altura > 0 && s.contorno.length >= 3);
        assert.equal(s.color, color[s.capa]);
      }
      assert.equal(e.alturaNivel, n.altura);
    }
  }
});

test("las capas apagadas no se dibujan y las cañerías quedan sobre la losa", () => {
  const nivel = plano.niveles[0]!.numero;
  const apagadas = escena(plano, nivel, NINGUNA);
  assert.equal(apagadas.solidos.length, 0);
  assert.equal(apagadas.lineas.length, 0);
  assert.equal(apagadas.marcadores.length, 0);
  assert.ok(apagadas.zonas.length > 0, "los recintos siempre se ven");

  const soloSanitaria = escena(plano, nivel, { ...NINGUNA, sanitaria: true });
  assert.ok(soloSanitaria.solidos.every((s) => s.capa === "sanitaria"));
  assert.ok(soloSanitaria.lineas.every((l) => l.capa === "sanitaria"));

  const todas = escena(plano, nivel);
  assert.ok(todas.lineas.length > 0, "el plano Los Aromos trae cañerías o cables");
  for (const l of todas.lineas) assert.ok(l.altura >= GROSOR_LOSA + RADIO_LINEA);
  assert.ok(todas.solidos.filter((s) => s.capa === "sanitaria").every((s) => s.opacidad < 1));
});

test("recintos con hallazgos llevan su semáforo y los marcadores flotan sobre los muros", () => {
  const nivel = hallazgosDelNivel(plano, hallazgos, 2).marcadores.length > 0 ? 2 : plano.niveles[0]!.numero;
  const e = escena(plano, nivel);
  const conSemaforo = e.zonas.filter((z) => z.prioridad);
  assert.ok(conSemaforo.length > 0);
  for (const z of conSemaforo) {
    assert.equal(z.colorLosa, semaforo[z.prioridad!].suave);
    assert.equal(z.volumen?.color, semaforo[z.prioridad!].fill);
    assert.equal(z.volumen?.altura, e.alturaNivel);
  }
  assert.ok(e.marcadores.length > 0);
  const techo = Math.max(...e.solidos.map((s) => s.base + s.altura));
  assert.ok(e.alturaMarcador > techo && e.alturaMarcador >= plano3d.alturaMarcador);

  // Sin la capa de hallazgos, el piso vuelve a su color.
  const sinHallazgos = escena(plano, nivel, { ...TODAS, hallazgos: false });
  assert.ok(sinHallazgos.zonas.every((z) => z.prioridad === null && z.colorLosa === color.recinto && z.volumen === null));
});

test("ejes: la y del plano pasa a z y la escena queda centrada", () => {
  const c = centroPlano(plano);
  assert.deepEqual(aTres({ x: c.x, y: c.y }, 1.5, c), [0, 1.5, 0]);
  assert.deepEqual(aTres({ x: 0, y: 0 }, 0, { x: 5, y: 2 }), [-5, 0, -2]);
});

test("la cámara parte afuera del plano mirando su centro, y los marcadores crecen en planos grandes", () => {
  const { posicion, objetivo, distanciaMax } = encuadre(plano, 2.6);
  const lado = Math.max(plano.ancho, plano.largo);
  assert.ok(Math.hypot(...posicion) > lado, "la cámara ve el piso entero");
  assert.ok(posicion[1] > 2.6);
  assert.equal(objetivo[0], 0);
  assert.ok(distanciaMax > Math.hypot(...posicion));
  assert.equal(escalaMarcador({ ...plano, ancho: 10, largo: 8 }), 1);
  assert.equal(escalaMarcador({ ...plano, ancho: 60, largo: 20 }), 3);
});

test("pisos de abajo: la galería de la casa muestra el piso 1 debajo, y se pueden apagar", () => {
  const casa = planosEjemplo.find((p) => p.id === "casa")!.plano;
  assert.deepEqual(nivelesDeAbajo(casa, 2).map((n) => n.numero), [1]);
  assert.deepEqual(nivelesDeAbajo(casa, 1), []);
  const capas = { arquitectura: true, estructura: true, electrica: true, sanitaria: true, clima: true, gas: true, hallazgos: true };
  const arriba = escenaDelNivel(casa, 2, capas, [], new Map());
  assert.equal(arriba.abajo.length, 1);
  assert.equal(arriba.abajo[0]!.desnivel, -2.5);
  assert.equal(arriba.abajo[0]!.recintos.length, 6);
  assert.ok(arriba.abajo[0]!.solidos.length > 0 && arriba.abajo[0]!.solidos.every((s) => s.opacidad < 1));
  assert.equal(escenaDelNivel(casa, 2, capas, [], new Map(), false).abajo.length, 0);
});

test("techo: solo sobre el último piso, cubre la casa con alero y se puede quitar", () => {
  const ej = planosEjemplo.find((p) => p.id === "dos-pisos")!;
  const casa = ej.plano;
  assert.equal(ultimoNivel(casa), 2);
  // Piezas en los dos pisos.
  assert.ok(recintosDelNivel(casa, 1).length >= 5 && recintosDelNivel(casa, 2).length >= 6);

  const { marcadores } = hallazgosDelNivel(casa, ej.hallazgos, 2);
  const conTecho = escenaDelNivel(casa, 2, TODAS, marcadores, semaforoPorRecinto(marcadores), true, true);
  const t = conTecho.techo!;
  assert.ok(t.minX <= -ALERO + 0.2 && t.maxX >= casa.ancho + ALERO - 0.2);
  assert.ok(t.minY <= -ALERO + 0.2 && t.maxY >= casa.largo + ALERO - 0.2);
  assert.ok(t.base >= 2.5 && t.alto > 1);
  assert.equal(t.eje, "x");
  // Los marcadores flotan sobre la cumbrera, para verse con el techo puesto.
  assert.ok(conTecho.alturaMarcador > t.base + t.alto);

  assert.equal(escenaDelNivel(casa, 2, TODAS, [], new Map(), true, false).techo, null);
  assert.equal(escenaDelNivel(casa, 1, TODAS, [], new Map(), true, true).techo, null);
});
