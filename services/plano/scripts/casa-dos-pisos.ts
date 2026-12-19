/**
 * Casa de ejemplo de 2 pisos (ficticia, 10 × 8 m) con piezas en ambos pisos, como modelo IFC4,
 * y el plano que PLANO genera desde ese IFC. Sirve para probar la subida de modelos y el visor.
 *
 *   node services/plano/scripts/casa-dos-pisos.ts
 *
 * Escribe `ejemplos/casa-dos-pisos.ifc` y `ejemplos/plano-casa-dos-pisos.json`.
 * La web usa una copia del plano en `apps/web/src/ejemplos/plano-casa-dos-pisos.json`.
 *
 * Coordenadas del IFC: x al oriente, y al norte; la calle queda al sur (y = 0).
 */
import { writeFileSync } from "node:fs";
import { leerIfc } from "../src/ifc.ts";
import { planoDesdeModelo } from "../src/modelo.ts";
import { ifcSintetico, type Caja, type PisoSintetico } from "../test/ifc-sintetico.ts";

const ANCHO = 10;
const LARGO = 8;
const ALTO_MURO = 2.6;
const EXT = 0.2;
const INT = 0.12;
const ALTO_PUERTA = 2.1;

interface Vano {
  /** Distancia desde el inicio del muro al centro de la puerta. */
  en: number;
  ancho: number;
}

/** Muro recto horizontal o vertical, cortado donde van las puertas. */
function muro(x1: number, y1: number, x2: number, y2: number, espesor: number, vanos: Vano[] = []) {
  const horizontal = y1 === y2;
  const largo = horizontal ? x2 - x1 : y2 - y1;
  const tramos: [number, number][] = [];
  let desde = 0;
  for (const v of [...vanos].sort((a, b) => a.en - b.en)) {
    tramos.push([desde, v.en - v.ancho / 2]);
    desde = v.en + v.ancho / 2;
  }
  tramos.push([desde, largo]);
  const caja = (a: number, b: number, h: number, z = 0): Caja =>
    horizontal
      ? { x: x1 + (a + b) / 2, y: y1, ancho: b - a, largo: espesor, h, z }
      : { x: x1, y: y1 + (a + b) / 2, ancho: espesor, largo: b - a, h, z };
  // Los muros exteriores se alargan medio espesor en cada punta para cerrar las esquinas.
  const extra = espesor === EXT ? EXT / 2 : 0;
  const muros = tramos
    .filter(([a, b]) => b - a > 0.01)
    .map(([a, b]) => ({ ...caja(a === 0 ? a - extra : a, b === largo ? b + extra : b, ALTO_MURO), externo: espesor === EXT }));
  const puertas = vanos.map((v) => caja(v.en - v.ancho / 2, v.en + v.ancho / 2, ALTO_PUERTA));
  return { muros, puertas };
}

function juntar(partes: { muros: (Caja & { externo: boolean })[]; puertas: Caja[] }[]) {
  return { muros: partes.flatMap((p) => p.muros), puertas: partes.flatMap((p) => p.puertas) };
}

/** Recinto entre dos esquinas, separado de los muros. */
function pieza(nombre: string, nombreLargo: string, x0: number, y0: number, x1: number, y1: number) {
  const m = 0.08;
  return { nombre, nombreLargo, x: (x0 + x1) / 2, y: (y0 + y1) / 2, ancho: x1 - x0 - 2 * m, largo: y1 - y0 - 2 * m, h: 2.5 };
}

/** Cañería o cable recto a una altura, como caja delgada. */
function tramo(x0: number, y0: number, x1: number, y1: number, z: number): Caja {
  const d = 0.04;
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, ancho: Math.max(d, Math.abs(x1 - x0)), largo: Math.max(d, Math.abs(y1 - y0)), h: d, z };
}

const perimetro = (frente: Vano[]) => [
  muro(0, 0, ANCHO, 0, EXT, frente),
  muro(0, LARGO, ANCHO, LARGO, EXT),
  muro(0, 0, 0, LARGO, EXT),
  muro(ANCHO, 0, ANCHO, LARGO, EXT),
];

const piso1 = juntar([
  ...perimetro([{ en: 2.5, ancho: 1 }]),
  muro(0, 5, 6, 5, INT, [{ en: 1.25, ancho: 0.8 }, { en: 4.5, ancho: 0.9 }]),
  muro(2.5, 5, 2.5, LARGO, INT),
  muro(6, 0, 6, LARGO, INT, [{ en: 2, ancho: 1 }, { en: 4.3, ancho: 0.9 }, { en: 6.8, ancho: 0.9 }]),
  muro(6, 3.5, ANCHO, 3.5, INT, [{ en: 2.4, ancho: 0.9 }]),
]);

const piso2 = juntar([
  ...perimetro([]),
  muro(0, 4.5, ANCHO, 4.5, INT, [{ en: 3.8, ancho: 0.8 }, { en: 5.2, ancho: 0.8 }, { en: 8.6, ancho: 0.8 }]),
  muro(4.5, 0, 4.5, 4.5, INT),
  muro(7.5, 0, 7.5, 4.5, INT),
  muro(3, 4.5, 3, LARGO, INT, [{ en: 2.4, ancho: 0.8 }]),
  muro(6, 4.5, 6, LARGO, INT, [{ en: 1.5, ancho: 1 }]),
]);

const pisos: PisoSintetico[] = [
  {
    nombre: "Primer piso",
    cota: 0,
    espacios: [
      pieza("C1-LIV", "Living comedor", 0, 0, 6, 5),
      pieza("C1-COC", "Cocina", 6, 0, 10, 3.5),
      pieza("C1-HAL", "Hall y escalera", 6, 3.5, 10, 8),
      pieza("C1-BAN", "Baño de visitas", 0, 5, 2.5, 8),
      pieza("C1-EST", "Estudio", 2.5, 5, 6, 8),
    ],
    ...piso1,
    tuberias: [tramo(6.3, 3.25, 9.7, 3.25, 0.4), tramo(0.25, 5.3, 0.25, 7.7, 0.3), tramo(0.25, 7.75, 2.2, 7.75, 0.3)],
    cables: [tramo(0.5, 2.5, 9.5, 2.5, 2.35), tramo(6.5, 6, 9.5, 6, 2.35), tramo(3, 6.5, 5.5, 6.5, 2.35)],
  },
  {
    nombre: "Segundo piso",
    cota: 2.8,
    espacios: [
      pieza("C2-DOR1", "Dormitorio principal", 0, 0, 4.5, 4.5),
      pieza("C2-DOR2", "Dormitorio 2", 4.5, 0, 7.5, 4.5),
      pieza("C2-DOR3", "Dormitorio 3", 7.5, 0, 10, 4.5),
      pieza("C2-BAN", "Baño", 0, 4.5, 3, 8),
      pieza("C2-EST", "Sala de estar", 3, 4.5, 6, 8),
      pieza("C2-HAL", "Escalera y pasillo", 6, 4.5, 10, 8),
    ],
    ...piso2,
    tuberias: [tramo(0.25, 4.8, 0.25, 7.7, 0.3), tramo(0.25, 7.75, 2.7, 7.75, 0.3)],
    cables: [tramo(0.5, 2.2, 9.5, 2.2, 2.35), tramo(3.3, 6.2, 9.5, 6.2, 2.35)],
  },
];

const ifc = ifcSintetico(pisos);
const carpeta = new URL("../ejemplos/", import.meta.url);
writeFileSync(new URL("casa-dos-pisos.ifc", carpeta), ifc);

const { plano, avisos, resumen } = planoDesdeModelo(await leerIfc(new TextEncoder().encode(ifc)), {
  empresa_id: "emp-andes",
  obra_id: "obra-casa-dos-pisos",
  id: "pla-casa-dos-pisos",
  ahora: new Date("2026-12-19T12:00:00-03:00"),
});
writeFileSync(new URL("plano-casa-dos-pisos.json", carpeta), JSON.stringify(plano, null, 2) + "\n");
console.log(resumen);
for (const a of avisos) console.log(`Aviso: ${a}`);
