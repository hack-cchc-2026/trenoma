/**
 * Restorán ficticio de 24 × 16 m (más patio de servicio) en DXF, con cada especialidad en su capa:
 * arquitectura (muros, puertas, ventanas), estructura (pilares y ejes), recintos con nombre y código,
 * eléctrica (empalme, tableros, luminarias, interruptores, enchufes, fuerza y equipos de frío), sanitaria
 * (agua fría, agua caliente, alcantarillado, artefactos, cámaras y desgrasadora), gas natural (medidor,
 * regulador, llaves, red hasta la cocina y el calefont) y extracción y clima de apoyo.
 *
 * Lo pasa por el lector CAD de MODUAR (`leerArchivoCad` + `planoDesdeCad`) y revisa que cada equipo caiga
 * en el recinto donde se dibujó (sale con error si alguno no). Deja `ejemplos/restoran-instalaciones.dxf` y
 * su plano `ejemplos/plano-restoran-instalaciones.json`; con una carpeta, los deja ahí con un informe.
 *   node scripts/crear-restoran-cad.ts [carpeta]
 * En metros, y hacia arriba como en CAD. DXF R12 en ANSI 1252 (abre en AutoCAD, BricsCAD, LibreCAD, QCAD).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { leerArchivoCad } from "../src/cad/leer.ts";
import { planoDesdeCad } from "../src/cad/a-plano.ts";
import { Dxf } from "../test/dxf-sintetico.ts";

const conCarpeta = process.argv[2] !== undefined;
const salida = conCarpeta ? resolve(process.argv[2]!) : new URL("../ejemplos", import.meta.url).pathname;
mkdirSync(salida, { recursive: true });

const EXT = 0.2; // muro exterior
const INT = 0.15; // tabique

const d = new Dxf({ insunits: 6 })
  .capa("A-MUROS", 7)
  .capa("A-PUERTAS", 3)
  .capa("A-VENTANAS", 4)
  .capa("S-PILARES", 7)
  .capa("S-EJES", 9)
  .capa("RECINTOS", 8)
  .capa("TEXTOS", 7)
  .capa("COTAS", 2)
  .capa("MOBILIARIO", 8)
  .capa("A-ARTEFACTOS", 8)
  .capa("E-EMPALME", 1)
  .capa("E-TABLERO", 1)
  .capa("E-ALUMBRADO", 1)
  .capa("E-ENCHUFES", 1)
  .capa("E-FUERZA", 1)
  .capa("IS-AF", 5)
  .capa("IS-AC", 1)
  .capa("IS-ALC", 3)
  .capa("IG-GAS", 30)
  .capa("M-EXTRACCION", 6)
  .capa("M-CLIMA", 6);

// ── Bloques (base al centro; lo dibujado en la capa "0" toma la capa del inserto) ─────────────
const caja = (b: Dxf, w: number, h: number) => b.rectangulo("0", -w / 2, -h / 2, w, h);
d.bloque("PUERTA-90", [0, 0], (b) => b.linea("0", 0, 0, 0, 0.9).arco("0", 0, 0, 0.9, 0, 90));
d.bloque("LUMINARIA", [0, 0], (b) => b.circulo("0", 0, 0, 0.15).linea("0", -0.1, -0.1, 0.1, 0.1).linea("0", -0.1, 0.1, 0.1, -0.1));
d.bloque("LUMINARIA LED 60X60", [0, 0], (b) => caja(b, 0.6, 0.6).linea("0", -0.3, -0.3, 0.3, 0.3).linea("0", -0.3, 0.3, 0.3, -0.3));
d.bloque("LUMINARIA ESTANCA", [0, 0], (b) => caja(b, 1.2, 0.2).circulo("0", 0, 0, 0.06));
d.bloque("FOCO EXTERIOR", [0, 0], (b) => b.circulo("0", 0, 0, 0.12).circulo("0", 0, 0, 0.05));
d.bloque("INTERRUPTOR", [0, 0], (b) => b.circulo("0", 0, 0, 0.06).linea("0", 0.04, 0.04, 0.14, 0.14));
d.bloque("ENCHUFE", [0, 0], (b) => caja(b, 0.2, 0.1).linea("0", 0, -0.05, 0, 0.05));
d.bloque("ENCHUFE FUERZA 380V", [0, 0], (b) => caja(b, 0.24, 0.14).linea("0", -0.12, -0.07, 0.12, 0.07).linea("0", -0.12, 0.07, 0.12, -0.07));
d.bloque("EMPALME", [0, 0], (b) => caja(b, 0.5, 0.25).circulo("0", 0, 0, 0.08));
d.bloque("TG", [0, 0], (b) => caja(b, 0.6, 0.2).linea("0", -0.3, -0.1, 0.3, 0.1));
d.bloque("TDA COCINA", [0, 0], (b) => caja(b, 0.4, 0.15).linea("0", -0.2, -0.075, 0.2, 0.075));
d.bloque("TDA SALON", [0, 0], (b) => caja(b, 0.4, 0.15).linea("0", -0.2, -0.075, 0.2, 0.075));
d.bloque("REFRIGERADOR", [0, 0], (b) => caja(b, 1.4, 0.75).linea("0", 0, -0.375, 0, 0.375));
d.bloque("MAQUINA DE HIELO", [0, 0], (b) => caja(b, 0.7, 0.7).circulo("0", 0, 0, 0.2));
d.bloque("EVAPORADOR CAMARA DE FRIO", [0, 0], (b) => caja(b, 1.1, 0.45).linea("0", -0.55, 0, 0.55, 0));
d.bloque("WC", [0, 0], (b) => b.rectangulo("0", -0.2, 0.15, 0.4, 0.2).polilinea("0", [[-0.18, 0.15], [-0.18, -0.15, 1], [0.18, -0.15], [0.18, 0.15]]));
d.bloque("URINARIO", [0, 0], (b) => b.polilinea("0", [[-0.18, 0.1], [0.18, 0.1], [0.18, -0.05], [-0.18, -0.05, 1]], true));
d.bloque("LAVAMANOS", [0, 0], (b) => caja(b, 0.5, 0.4).circulo("0", 0, 0, 0.12));
d.bloque("DUCHA", [0, 0], (b) => caja(b, 0.8, 0.8).circulo("0", 0, 0, 0.05));
d.bloque("LAVAPLATOS", [0, 0], (b) => caja(b, 1, 0.55).rectangulo("0", -0.45, -0.2, 0.4, 0.4).rectangulo("0", 0.05, -0.2, 0.4, 0.4));
d.bloque("LAVAVAJILLAS", [0, 0], (b) => caja(b, 0.65, 0.65).linea("0", -0.325, 0.2, 0.325, 0.2));
d.bloque("PILETA", [0, 0], (b) => caja(b, 0.3, 0.3).circulo("0", 0, 0, 0.08));
d.bloque("MEDIDOR AGUA", [0, 0], (b) => caja(b, 0.4, 0.25).circulo("0", 0, 0, 0.07));
d.bloque("LLAVE DE PASO", [0, 0], (b) => b.polilinea("0", [[-0.07, -0.06], [0.07, 0.06], [0.07, -0.06], [-0.07, 0.06]], true));
d.bloque("CAMARA INSPECCION", [0, 0], (b) => caja(b, 0.6, 0.6).linea("0", -0.3, -0.3, 0.3, 0.3));
d.bloque("CAMARA DESGRASADORA", [0, 0], (b) => caja(b, 1, 0.7).linea("0", -0.5, 0, 0.5, 0));
d.bloque("MEDIDOR GAS", [0, 0], (b) => caja(b, 0.4, 0.25).linea("0", -0.2, -0.125, 0.2, 0.125));
d.bloque("REGULADOR", [0, 0], (b) => b.circulo("0", 0, 0, 0.12).linea("0", -0.12, 0, 0.12, 0));
d.bloque("LLAVE GAS", [0, 0], (b) => b.polilinea("0", [[-0.07, -0.06], [0.07, 0.06], [0.07, -0.06], [-0.07, 0.06]], true));
d.bloque("COCINA INDUSTRIAL 6 PLATOS", [0, 0], (b) => {
  caja(b, 1.2, 0.85);
  for (const x of [-0.4, 0, 0.4]) for (const y of [-0.18, 0.18]) b.circulo("0", x, y, 0.11);
});
d.bloque("PLANCHA", [0, 0], (b) => caja(b, 0.9, 0.8).rectangulo("0", -0.4, -0.3, 0.8, 0.6));
d.bloque("FREIDORA", [0, 0], (b) => caja(b, 0.5, 0.8).rectangulo("0", -0.18, -0.3, 0.36, 0.45));
d.bloque("MARMITA", [0, 0], (b) => caja(b, 0.9, 0.85).circulo("0", 0, 0, 0.32));
d.bloque("CALEFONT", [0, 0], (b) => caja(b, 0.45, 0.35).circulo("0", 0, 0, 0.08));
d.bloque("CAMPANA", [0, 0], (b) => caja(b, 1.9, 1).linea("0", -0.95, -0.5, 0.95, 0.5).linea("0", -0.95, 0.5, 0.95, -0.5));
d.bloque("SPLIT 36000", [0, 0], (b) => caja(b, 1.1, 0.25));
d.bloque("REJILLA", [0, 0], (b) => caja(b, 0.3, 0.3).linea("0", -0.15, 0, 0.15, 0));
d.bloque("MESA 4", [0, 0], (b) => {
  caja(b, 0.8, 0.8);
  for (const [x, y] of [[0, 0.6], [0, -0.6], [0.6, 0], [-0.6, 0]] as const) b.circulo("0", x, y, 0.2);
});
d.bloque("MESA 2", [0, 0], (b) => caja(b, 0.7, 0.7).circulo("0", 0, 0.55, 0.2).circulo("0", 0, -0.55, 0.2));

// ── Arquitectura ───────────────────────────────────────────────────────────────────────────────
type Tramo = [number, number];
/** Muro recto (horizontal o vertical) como contorno cerrado de su espesor, con vanos [desde, hasta] a lo largo. */
function muro(x1: number, y1: number, x2: number, y2: number, e: number, vanos: Tramo[] = []) {
  const horizontal = y1 === y2;
  const [a, b] = horizontal ? [Math.min(x1, x2), Math.max(x1, x2)] : [Math.min(y1, y2), Math.max(y1, y2)];
  const tramos: Tramo[] = [];
  let desde = a;
  for (const [v0, v1] of [...vanos].sort((p, q) => p[0] - q[0])) {
    if (v0 > desde) tramos.push([desde, v0]);
    desde = Math.max(desde, v1);
  }
  if (desde < b) tramos.push([desde, b]);
  for (const [t0, t1] of tramos) {
    if (horizontal) d.rectangulo("A-MUROS", t0, y1 - e / 2, t1 - t0, e);
    else d.rectangulo("A-MUROS", x1 - e / 2, t0, e, t1 - t0);
  }
}
/** Ventana: tres líneas en el vano (dos caras y el vidrio). */
function ventana(x1: number, y1: number, x2: number, y2: number, e: number) {
  const h = y1 === y2;
  for (const o of [-e / 2, 0, e / 2]) {
    if (h) d.linea("A-VENTANAS", x1, y1 + o, x2, y2 + o);
    else d.linea("A-VENTANAS", x1 + o, y1, x2 + o, y2);
  }
}
/** Puerta de una hoja en un vano. Horizontal: abre hacia +y (lado 1) o -y (lado -1). Vertical: hacia -x (1) o +x (-1). */
function puerta(x: number, y: number, ancho: number, horizontal: boolean, lado = 1) {
  const s = ancho / 0.9;
  if (horizontal) return d.insertar("A-PUERTAS", "PUERTA-90", lado > 0 ? x : x + ancho, y, { giro: lado > 0 ? 0 : 180, escala: [s, s] });
  return d.insertar("A-PUERTAS", "PUERTA-90", x, lado > 0 ? y : y + ancho, { giro: lado > 0 ? 90 : 270, escala: [s, s] });
}

// Contorno: fachada a la calle en y = 0.
muro(0, 0, 24, 0, EXT, [[1, 2.8], [5, 9], [10, 15]]);
muro(24, 0, 24, 16, EXT, [[1, 2.5], [5.6, 6.8], [8, 9.2]]);
muro(0, 16, 24, 16, EXT, [[1, 2.5], [13.5, 14.4], [18, 18.9]]);
muro(0, 0, 0, 16, EXT, [[5.5, 8.5]]);
// Tabiques.
muro(4, 0, 4, 16, INT, [[1, 3], [5, 9], [12, 14]]);
muro(0, 4, 2.5, 4, INT);
muro(0, 10, 24, 10, INT, [[1.5, 2.4], [6.5, 8.5], [10, 11], [18, 18.9], [21.5, 22.4]]);
muro(12, 10, 12, 16, INT, [[11, 13]]);
muro(17, 0, 17, 16, INT, [[5.4, 6.8], [10.6, 11.5]]);
muro(18.6, 0, 18.6, 7, INT, [[1, 1.9], [5.5, 6.4]]);
muro(18.6, 3.5, 24, 3.5, INT);
muro(17, 7, 24, 7, INT);
muro(20.5, 7, 20.5, 10, INT);
muro(17, 12.5, 24, 12.5, INT, [[18, 18.9], [21.5, 22.4]]);
muro(20.5, 12.5, 20.5, 16, INT);

// Ventanas (y el pase de la cocina al comedor).
for (const [a, b] of [[5, 9], [10, 15]] as const) ventana(a, 0, b, 0, 0.1);
for (const [a, b] of [[1, 2.5], [5.6, 6.8], [8, 9.2]] as const) ventana(24, a, 24, b, 0.1);
ventana(1, 16, 2.5, 16, 0.1);
ventana(0, 5.5, 0, 8.5, 0.1);
ventana(6.5, 10, 8.5, 10, 0.06);
d.texto("TEXTOS", 6.8, 9.6, 0.15, "PASE");

// Puertas: acceso de dos hojas, vaivén de la cocina, servicio, baños y patio.
puerta(1, 0, 0.9, true, 1).insertar("A-PUERTAS", "PUERTA-90", 2.8, 0, { giro: 90, escala: [1, 1] });
puerta(1.5, 10, 0.9, true, 1);
puerta(10, 10, 1, true, 1);
puerta(18, 10, 0.9, true, -1);
puerta(21.5, 10, 0.9, true, -1);
puerta(17, 10.6, 0.9, false, 1);
puerta(18.6, 1, 0.9, false, -1);
puerta(18.6, 5.5, 0.9, false, -1);
puerta(18, 12.5, 0.9, true, 1);
puerta(21.5, 12.5, 0.9, true, 1);
puerta(13.5, 16, 0.9, true, -1);
puerta(18, 16, 0.9, true, 1);

// ── Estructura: pilares 40 × 40 en la grilla de ejes y los ejes (capa que se omite) ──────────────
const EJES_X = [0, 6, 12, 17, 24];
const EJES_Y = [0, 5, 10, 16];
for (const x of EJES_X) for (const y of EJES_Y) d.rectangulo("S-PILARES", x - 0.2, y - 0.2, 0.4, 0.4);
EJES_X.forEach((x, i) => d.linea("S-EJES", x, -1.5, x, 17.5).circulo("S-EJES", x, -1.9, 0.35).texto("S-EJES", x - 0.1, -2, 0.25, String(i + 1)));
EJES_Y.forEach((y, i) => d.linea("S-EJES", -1.5, y, 25.5, y).circulo("S-EJES", -1.9, y, 0.35).texto("S-EJES", -2, y - 0.1, 0.25, "ABCD"[i]!));

// ── Recintos: polilínea cerrada en los ejes de muro, nombre, código y superficie ────────────────
interface Pieza {
  nombre: string;
  codigo: string;
  x: number;
  y: number;
  w: number;
  h: number;
}
const PIEZAS: Pieza[] = [
  { nombre: "Acceso", codigo: "ACC-01", x: 0, y: 0, w: 4, h: 4 },
  { nombre: "Barra", codigo: "BAR-01", x: 0, y: 4, w: 4, h: 6 },
  { nombre: "Comedor", codigo: "COM-01", x: 4, y: 0, w: 13, h: 10 },
  { nombre: "Hall baños", codigo: "HB-01", x: 17, y: 0, w: 1.6, h: 7 },
  { nombre: "Baño hombres", codigo: "BH-01", x: 18.6, y: 0, w: 5.4, h: 3.5 },
  { nombre: "Baño mujeres", codigo: "BM-01", x: 18.6, y: 3.5, w: 5.4, h: 3.5 },
  { nombre: "Camarín personal", codigo: "CAM-01", x: 17, y: 7, w: 3.5, h: 3 },
  { nombre: "Oficina", codigo: "OF-01", x: 20.5, y: 7, w: 3.5, h: 3 },
  { nombre: "Lavado", codigo: "LAV-01", x: 0, y: 10, w: 4, h: 6 },
  { nombre: "Cocina", codigo: "COC-01", x: 4, y: 10, w: 8, h: 6 },
  { nombre: "Preparación", codigo: "PRE-01", x: 12, y: 10, w: 5, h: 6 },
  { nombre: "Pasillo de servicio", codigo: "PS-01", x: 17, y: 10, w: 7, h: 2.5 },
  { nombre: "Bodega seca", codigo: "BOD-01", x: 17, y: 12.5, w: 3.5, h: 3.5 },
  { nombre: "Cámara de frío", codigo: "CF-01", x: 20.5, y: 12.5, w: 3.5, h: 3.5 },
  { nombre: "Patio de servicio", codigo: "PAT-01", x: 8, y: 16, w: 16, h: 3 },
];
/** Dónde va el rótulo de cada pieza, para que no tape los equipos. */
const ROTULO: Record<string, [number, number]> = {
  "ACC-01": [0.5, 2.9],
  "BAR-01": [1.4, 9.3],
  "COM-01": [8.2, 5.3],
  "HB-01": [17.15, 2.2],
  "BH-01": [19, 2.4],
  "BM-01": [19, 4.9],
  "CAM-01": [17.2, 8.3],
  "OF-01": [20.8, 7.9],
  "LAV-01": [0.4, 11.4],
  "COC-01": [6.4, 13.2],
  "PRE-01": [12.5, 13.3],
  "PS-01": [19.5, 11.7],
  "BOD-01": [17.3, 13.6],
  "CF-01": [20.8, 13.6],
  "PAT-01": [13.6, 18.4],
};
const m2 = (p: Pieza) => `${(p.w * p.h).toFixed(1).replace(".", ",")} m2`;
for (const p of PIEZAS) {
  d.polilinea("RECINTOS", [[p.x, p.y], [p.x + p.w, p.y], [p.x + p.w, p.y + p.h], [p.x, p.y + p.h]], true);
  const [tx, ty] = ROTULO[p.codigo]!;
  const alto = p.w < 2 ? 0.14 : 0.24;
  d.texto("TEXTOS", tx, ty, alto, p.nombre).texto("TEXTOS", tx, ty - alto * 1.5, alto * 0.7, p.codigo).texto("TEXTOS", tx, ty - alto * 2.7, alto * 0.7, m2(p));
}
d.texto("TEXTOS", 5, -3.2, 0.5, "RESTORÁN DE EJEMPLO (FICTICIO) · PLANTA 1° PISO · ESC 1:100");
d.texto("TEXTOS", 5, -3.9, 0.25, "Arquitectura, estructura, eléctrica, sanitaria, gas y clima en capas separadas. Datos ficticios para MODUAR.");

// Cotas generales.
d.linea("COTAS", 0, -0.8, 24, -0.8).linea("COTAS", 0, -0.65, 0, -0.95).linea("COTAS", 24, -0.65, 24, -0.95).texto("COTAS", 11.6, -0.7, 0.2, "24,00");
d.linea("COTAS", 25, 0, 25, 16).linea("COTAS", 24.85, 0, 25.15, 0).linea("COTAS", 24.85, 16, 25.15, 16).texto("COTAS", 25.1, 7.6, 0.2, "16,00", 90);

// Mobiliario (se omite al pasar al plano; queda para que el dibujo se lea como restorán).
for (const x of [6, 8.5, 11, 13.5]) for (const y of [2, 4.5]) d.insertar("MOBILIARIO", "MESA 4", x, y);
for (const x of [6, 8, 10, 12, 14, 16]) d.insertar("MOBILIARIO", "MESA 2", x, 7.2);
d.rectangulo("MOBILIARIO", 3.2, 4.6, 0.6, 4.8); // mesón de la barra
d.rectangulo("MOBILIARIO", 6, 12.2, 3.2, 1).texto("MOBILIARIO", 6.2, 12.6, 0.15, "MESÓN CENTRAL INOX");
d.rectangulo("MOBILIARIO", 12.4, 10.4, 0.7, 2.4).rectangulo("MOBILIARIO", 17.2, 12.8, 0.6, 3);
d.rectangulo("MOBILIARIO", 17.2, 7.2, 1.2, 0.45).texto("MOBILIARIO", 17.25, 7.7, 0.12, "LOCKERS");

// ── Instalaciones: cada equipo se anota con el recinto donde debe caer ──────────────────────────
interface Esperado {
  capa: string;
  bloque: string;
  x: number;
  y: number;
  recinto: string;
}
const esperados: Esperado[] = [];
function pon(capa: string, bloque: string, x: number, y: number, recinto: string, giro = 0) {
  if (!PIEZAS.some((p) => p.codigo === recinto)) throw new Error(`Recinto ${recinto} no existe`);
  d.insertar(capa, bloque, x, y, { giro });
  esperados.push({ capa, bloque, x, y, recinto });
}
const red = (capa: string, puntos: [number, number][]) => d.polilinea(capa, puntos);

// Eléctrica: empalme en el patio, tablero general en el pasillo y dos tableros de distribución.
pon("E-EMPALME", "EMPALME", 23.4, 16.4, "PAT-01");
pon("E-TABLERO", "TG", 23.6, 11.2, "PS-01", 90);
pon("E-TABLERO", "TDA COCINA", 4.35, 10.6, "COC-01", 90);
pon("E-TABLERO", "TDA SALON", 0.3, 4.6, "BAR-01", 90);
red("E-TABLERO", [[23.4, 16.4], [23.6, 16.1], [23.6, 11.2]]);
red("E-TABLERO", [[23.6, 11.2], [23.6, 11.9], [4.35, 11.9], [4.35, 10.6]]);
red("E-TABLERO", [[4.35, 10.6], [3.7, 10.3], [3.7, 9.7], [0.3, 9.7], [0.3, 4.6]]);
d.texto("E-TABLERO", 18, 12.05, 0.12, "ALIM. TDA COCINA 4x10 mm2").texto("E-TABLERO", 0.45, 9.1, 0.12, "ALIM. TDA SALÓN");

// Alumbrado: cada grupo es un circuito desde su tablero.
const LUM: { bloque: string; tablero: [number, number]; puntos: [number, number, string][] }[] = [
  { bloque: "LUMINARIA", tablero: [0.3, 4.6], puntos: [[2, 2, "ACC-01"], [2, 6, "BAR-01"], [2, 8.5, "BAR-01"]] },
  { bloque: "LUMINARIA", tablero: [0.3, 4.6], puntos: [[6, 3.2, "COM-01"], [9, 3.2, "COM-01"], [12, 3.2, "COM-01"], [15, 3.2, "COM-01"]] },
  { bloque: "LUMINARIA", tablero: [0.3, 4.6], puntos: [[6, 6.2, "COM-01"], [9, 6.2, "COM-01"], [12, 6.2, "COM-01"], [15, 6.2, "COM-01"]] },
  { bloque: "LUMINARIA", tablero: [23.6, 11.2], puntos: [[22.25, 8.5, "OF-01"], [18.75, 8.6, "CAM-01"], [17.8, 4, "HB-01"], [21.3, 5.6, "BM-01"], [21.3, 1.4, "BH-01"]] },
  { bloque: "LUMINARIA LED 60X60", tablero: [4.35, 10.6], puntos: [[5.8, 11.3, "COC-01"], [8.1, 11.3, "COC-01"], [10.4, 11.3, "COC-01"], [10.4, 14.3, "COC-01"], [8.1, 14.3, "COC-01"], [5.8, 14.3, "COC-01"]] },
  { bloque: "LUMINARIA LED 60X60", tablero: [4.35, 10.6], puntos: [[13.8, 11.3, "PRE-01"], [15.8, 11.3, "PRE-01"], [15.8, 14.3, "PRE-01"], [13.8, 14.3, "PRE-01"]] },
  { bloque: "LUMINARIA", tablero: [4.35, 10.6], puntos: [[2, 11.6, "LAV-01"], [2, 14.4, "LAV-01"]] },
  { bloque: "LUMINARIA", tablero: [23.6, 11.2], puntos: [[22.2, 11.25, "PS-01"], [19, 11.25, "PS-01"]] },
  { bloque: "LUMINARIA ESTANCA", tablero: [23.6, 11.2], puntos: [[18.75, 14.6, "BOD-01"], [22.25, 14.3, "CF-01"]] },
  { bloque: "FOCO EXTERIOR", tablero: [23.6, 11.2], puntos: [[22, 17.6, "PAT-01"], [17, 17.6, "PAT-01"], [12, 17.6, "PAT-01"]] },
];
for (const g of LUM) {
  for (const [x, y, r] of g.puntos) pon("E-ALUMBRADO", g.bloque, x, y, r);
  red("E-ALUMBRADO", [g.tablero, ...g.puntos.map(([x, y]) => [x, y] as [number, number])]);
}
// Interruptores junto a las puertas.
for (const [x, y, r] of [
  [3.6, 3.4, "ACC-01"], [4.4, 3.4, "COM-01"], [11.3, 9.7, "COM-01"], [17.3, 4.9, "HB-01"], [18.9, 2.1, "BH-01"], [18.9, 6.6, "BM-01"],
  [19.1, 9.7, "CAM-01"], [22.6, 9.7, "OF-01"], [2.7, 10.3, "LAV-01"], [11.3, 10.3, "COC-01"], [12.3, 13.3, "PRE-01"], [17.3, 11.8, "PS-01"],
  [19.1, 12.8, "BOD-01"], [22.6, 12.8, "CF-01"],
] as const)
  pon("E-ALUMBRADO", "INTERRUPTOR", x, y, r);

// Enchufes por recinto, cada grupo un circuito.
const ENCH: { tablero: [number, number]; puntos: [number, number, string][] }[] = [
  { tablero: [0.3, 4.6], puntos: [[0.25, 2, "ACC-01"], [0.25, 9.3, "BAR-01"], [3.6, 6, "BAR-01"]] },
  { tablero: [0.3, 4.6], puntos: [[4.3, 9.7, "COM-01"], [9.5, 9.7, "COM-01"], [16.7, 9.7, "COM-01"], [16.7, 2.5, "COM-01"], [4.3, 0.3, "COM-01"]] },
  { tablero: [4.35, 10.6], puntos: [[5, 10.3, "COC-01"], [9, 10.3, "COC-01"], [11.7, 12, "COC-01"], [11.7, 14.6, "COC-01"]] },
  { tablero: [4.35, 10.6], puntos: [[12.3, 15, "PRE-01"], [15.5, 10.3, "PRE-01"], [16.7, 12, "PRE-01"]] },
  { tablero: [23.6, 11.2], puntos: [[23.7, 8, "OF-01"], [21, 9.7, "OF-01"], [20.2, 7.4, "CAM-01"], [23.7, 2.8, "BH-01"], [23.7, 4.2, "BM-01"]] },
  { tablero: [23.6, 11.2], puntos: [[17.3, 14.5, "BOD-01"], [23.7, 12.8, "CF-01"], [12.5, 16.3, "PAT-01"]] },
];
for (const g of ENCH) {
  for (const [x, y, r] of g.puntos) pon("E-ENCHUFES", "ENCHUFE", x, y, r);
  red("E-ENCHUFES", [g.tablero, ...g.puntos.map(([x, y]) => [x, y] as [number, number])]);
}

// Fuerza: equipos de frío y enchufes trifásicos de cocina.
pon("E-FUERZA", "REFRIGERADOR", 11.2, 15.4, "COC-01");
pon("E-FUERZA", "REFRIGERADOR", 16.4, 13.6, "PRE-01", 90);
pon("E-FUERZA", "REFRIGERADOR", 0.6, 5.4, "BAR-01", 90);
pon("E-FUERZA", "MAQUINA DE HIELO", 0.55, 8.6, "BAR-01");
pon("E-FUERZA", "EVAPORADOR CAMARA DE FRIO", 22.25, 15.6, "CF-01");
pon("E-FUERZA", "ENCHUFE FUERZA 380V", 1.8, 15.8, "LAV-01");
pon("E-FUERZA", "ENCHUFE FUERZA 380V", 4.3, 13.2, "COC-01");
red("E-FUERZA", [[4.35, 10.6], [4.4, 10.4], [11.75, 10.4], [11.75, 15.4], [11.2, 15.4]]);
red("E-FUERZA", [[11.75, 13.6], [16.4, 13.6]]);
red("E-FUERZA", [[4.35, 10.6], [3.85, 10.5], [3.85, 15.8], [1.8, 15.8]]).polilinea("E-FUERZA", [[3.85, 13.2], [4.3, 13.2]]);
red("E-FUERZA", [[0.3, 4.6], [0.25, 5.4], [0.6, 5.4]]).polilinea("E-FUERZA", [[0.25, 5.4], [0.25, 8.6], [0.55, 8.6]]);
red("E-FUERZA", [[23.6, 11.2], [23.85, 12], [23.85, 15.6], [22.25, 15.6]]);

// Sanitaria: artefactos (capa de arquitectura), medidor, llaves y redes.
for (const [x, y] of [[23.5, 0.6], [23.5, 1.7]] as const) pon("A-ARTEFACTOS", "WC", x, y, "BH-01", 90);
for (const x of [20.8, 21.8, 22.6] as const) pon("A-ARTEFACTOS", "URINARIO", x, 0.25, "BH-01", 180);
for (const x of [19.4, 20.3] as const) pon("A-ARTEFACTOS", "LAVAMANOS", x, 3.1, "BH-01");
for (const y of [4.3, 5.4, 6.5] as const) pon("A-ARTEFACTOS", "WC", 23.5, y, "BM-01", 90);
for (const x of [19.4, 20.3] as const) pon("A-ARTEFACTOS", "LAVAMANOS", x, 3.9, "BM-01");
pon("A-ARTEFACTOS", "DUCHA", 20, 9.5, "CAM-01");
pon("A-ARTEFACTOS", "WC", 17.4, 9.5, "CAM-01", 270);
pon("A-ARTEFACTOS", "LAVAMANOS", 19, 7.35, "CAM-01");
pon("A-ARTEFACTOS", "LAVAPLATOS", 0.6, 7, "BAR-01", 90);
pon("A-ARTEFACTOS", "LAVAPLATOS", 2.6, 15.6, "LAV-01");
pon("A-ARTEFACTOS", "LAVAVAJILLAS", 1.0, 15.55, "LAV-01");
pon("A-ARTEFACTOS", "LAVAPLATOS", 11.35, 13.5, "COC-01", 90);
pon("A-ARTEFACTOS", "LAVAPLATOS", 13, 15.6, "PRE-01");
pon("A-ARTEFACTOS", "LAVAPLATOS", 14.4, 15.6, "PRE-01");
pon("A-ARTEFACTOS", "PILETA", 2, 13, "LAV-01");
pon("A-ARTEFACTOS", "PILETA", 8, 13.6, "COC-01");
pon("A-ARTEFACTOS", "PILETA", 14.6, 12.4, "PRE-01");
pon("A-ARTEFACTOS", "PILETA", 21.3, 2.6, "BH-01");
pon("A-ARTEFACTOS", "PILETA", 21.3, 5.6, "BM-01");

pon("IS-AF", "MEDIDOR AGUA", 22.8, 18.4, "PAT-01");
pon("IS-AF", "LLAVE DE PASO", 22.8, 17.5, "PAT-01");
pon("IS-AF", "LLAVE DE PASO", 23.8, 3.5, "BH-01");
// Agua fría: matriz desde el medidor por el patio a la cocina, y por el muro oriente a los baños.
red("IS-AF", [[22.8, 18.4], [22.8, 16.4], [16.7, 16.4], [16.7, 15.75], [12.3, 15.75]]);
red("IS-AF", [[12.3, 15.75], [11.65, 15.75], [11.65, 13.5], [11.35, 13.5]]);
red("IS-AF", [[11.65, 13.5], [11.65, 10.35], [0.35, 10.35], [0.35, 15.75], [2.6, 15.75]]);
red("IS-AF", [[0.35, 10.35], [0.35, 7], [0.6, 7]]).polilinea("IS-AF", [[0.35, 8.6], [0.55, 8.6]]);
red("IS-AF", [[22.8, 17.2], [23.8, 17.2], [23.8, 0.6], [23.5, 0.6]]);
red("IS-AF", [[23.8, 3.3], [19.2, 3.3]]).polilinea("IS-AF", [[23.8, 3.7], [19.2, 3.7]]).polilinea("IS-AF", [[23.8, 0.35], [20.6, 0.35]]);
red("IS-AF", [[23.8, 7.15], [17.4, 7.15], [17.4, 9.5]]).polilinea("IS-AF", [[20, 7.15], [20, 9.5]]);
d.texto("IS-AF", 19, 16.55, 0.12, "AF %%c32 PPR").texto("IS-AF", 23.9, 9, 0.12, "AF %%c25", 90);
// Agua caliente desde el calefont del patio.
red("IS-AC", [[16.4, 16.5], [16.4, 15.6], [12.3, 15.6]]);
red("IS-AC", [[12.3, 15.6], [11.5, 15.6], [11.5, 13.6], [11.35, 13.6]]);
red("IS-AC", [[11.5, 13.6], [11.5, 10.45], [0.45, 10.45], [0.45, 15.6], [2.6, 15.6]]);
red("IS-AC", [[0.45, 10.45], [0.45, 7.1], [0.6, 7.1]]);
red("IS-AC", [[16.6, 16.6], [23.7, 16.6], [23.7, 3.4], [19.2, 3.4]]).polilinea("IS-AC", [[23.7, 3.6], [19.2, 3.6]]);
red("IS-AC", [[23.7, 7.25], [20, 7.25], [20, 9.4]]);
d.texto("IS-AC", 19, 16.75, 0.12, "AC %%c25 PPR");
// Alcantarillado: piletas y artefactos a la desgrasadora y a las cámaras del patio.
pon("IS-ALC", "CAMARA DESGRASADORA", 12.8, 18.2, "PAT-01");
pon("IS-ALC", "CAMARA INSPECCION", 16.5, 18.3, "PAT-01");
pon("IS-ALC", "CAMARA INSPECCION", 23.2, 18.4, "PAT-01");
pon("IS-ALC", "CAMARA INSPECCION", 9.2, 18.3, "PAT-01");
red("IS-ALC", [[1.0, 15.55], [2, 13], [8, 13.6], [11.35, 13.5], [11.9, 15.9], [12.8, 18.2]]);
red("IS-ALC", [[0.6, 7], [0.6, 9.9], [2, 13]]);
red("IS-ALC", [[14.6, 12.4], [14.4, 15.6], [13, 15.6], [12.8, 18.2]]);
red("IS-ALC", [[12.8, 18.2], [16.5, 18.3], [23.2, 18.4]]);
red("IS-ALC", [[20.8, 0.25], [22.6, 0.25], [23.5, 0.6], [23.5, 6.5], [23.3, 9.6], [23.3, 16.3], [23.2, 18.4]]);
red("IS-ALC", [[19.4, 3.1], [21.3, 2.6], [23.5, 1.7]]).polilinea("IS-ALC", [[19.4, 3.9], [21.3, 5.6], [23.5, 5.4]]);
red("IS-ALC", [[19, 7.35], [17.4, 9.5], [20, 9.5], [23.3, 9.6]]);
d.texto("IS-ALC", 14, 18.45, 0.12, "ALC %%c110 PVC").texto("IS-ALC", 5, 13.4, 0.12, "ALC %%c75");

// Gas natural: medidor, regulador y llave general en el patio; red a la línea de cocción y al calefont.
pon("IG-GAS", "MEDIDOR GAS", 9.1, 16.55, "PAT-01");
pon("IG-GAS", "REGULADOR", 9.8, 16.55, "PAT-01");
pon("IG-GAS", "LLAVE GAS", 10.35, 16.55, "PAT-01");
pon("IG-GAS", "LLAVE GAS", 10.35, 15.85, "COC-01");
pon("IG-GAS", "COCINA INDUSTRIAL 6 PLATOS", 5.3, 15.4, "COC-01");
pon("IG-GAS", "PLANCHA", 6.65, 15.4, "COC-01");
pon("IG-GAS", "FREIDORA", 7.5, 15.4, "COC-01");
pon("IG-GAS", "FREIDORA", 8.1, 15.4, "COC-01");
pon("IG-GAS", "MARMITA", 9.15, 15.4, "COC-01");
pon("IG-GAS", "CALEFONT", 16.4, 16.5, "PAT-01");
red("IG-GAS", [[9.1, 16.55], [10.9, 16.55], [10.9, 15.85], [4.75, 15.85]]);
red("IG-GAS", [[10.9, 16.55], [10.9, 16.7], [16.4, 16.7], [16.4, 16.5]]);
d.texto("IG-GAS", 11.1, 16.85, 0.12, "GN %%c32 Cu").texto("IG-GAS", 5.2, 15.95, 0.1, "GN %%c25 Cu").texto("IG-GAS", 8.6, 17, 0.12, "MEDIDOR GN 16 m3/h");

// Extracción y clima de apoyo.
pon("M-EXTRACCION", "CAMPANA", 6.1, 15.4, "COC-01");
pon("M-EXTRACCION", "CAMPANA", 8.6, 15.4, "COC-01");
pon("M-EXTRACCION", "REJILLA", 21.3, 2.2, "BH-01");
pon("M-EXTRACCION", "REJILLA", 21.3, 6.1, "BM-01");
red("M-EXTRACCION", [[6.1, 15.95], [9.8, 15.95], [9.8, 17.8]]);
red("M-EXTRACCION", [[21.3, 2.2], [24.4, 2.2]]).polilinea("M-EXTRACCION", [[21.3, 6.1], [24.4, 6.1]]);
d.texto("M-EXTRACCION", 9.95, 17.4, 0.12, "DUCTO EXTRACCIÓN 600x400");
pon("M-CLIMA", "SPLIT 36000", 7.5, 9.75, "COM-01");
pon("M-CLIMA", "SPLIT 36000", 14, 9.75, "COM-01");

// ── Escribir el DXF en ANSI 1252, con su página de códigos ─────────────────────────────────────
const texto = d.toString().replace("$ACADVER\r\n  1\r\nAC1009\r\n", "$ACADVER\r\n  1\r\nAC1009\r\n  9\r\n$DWGCODEPAGE\r\n  3\r\nANSI_1252\r\n");
const bytes = new Uint8Array(Buffer.from(texto, "latin1"));
const dxf = join(salida, "restoran-instalaciones.dxf");
writeFileSync(dxf, bytes);

// ── Leerlo con el lector de MODUAR y revisar ───────────────────────────────────────────────────
const ahora = new Date("2026-12-19T23:00:00Z");
const dibujo = await leerArchivoCad(bytes, {
  empresa_id: "emp-andes",
  obra_id: "obr-restoran",
  nombre: "restoran-instalaciones.dxf",
  subido_por: { id: "usr-oficina", nombre: "Oficina técnica" },
  ahora,
});
const { plano, avisos } = planoDesdeCad(dibujo, { obra_id: "obr-restoran" }, { ahora });

// Ids fijos, como el ejemplo del departamento.
let n = 0;
const ids = new Map<string, string>();
for (const r of plano.recintos) ids.set(r.id, `rec-${r.codigo.toLowerCase()}`);
const fijo = {
  ...plano,
  id: "pla-restoran-instalaciones",
  recintos: plano.recintos.map((r) => ({ ...r, id: ids.get(r.id)! })),
  capas: plano.capas.map((c) => ({ ...c, elementos: c.elementos.map((e) => ({ ...e, id: `${c.id}-${++n}`, ...(e.recintos ? { recintos: e.recintos.map((x) => ids.get(x) ?? x) } : {}) })) })),
};
writeFileSync(join(salida, "plano-restoran-instalaciones.json"), JSON.stringify(fijo, null, 1) + "\n");

const porCodigo = new Map(fijo.recintos.map((r) => [r.id, r.codigo]));
const lineas: string[] = [];
const fallas: string[] = [];
lineas.push(`DXF: ${conCarpeta ? dxf : "ejemplos/restoran-instalaciones.dxf"} (${bytes.length} bytes, ${dibujo.entidades} entidades, ${dibujo.capas.length} capas, ${dibujo.unidades}, ${dibujo.ancho} × ${dibujo.largo} m)`);
lineas.push(`Avisos del lector: ${dibujo.avisos.length ? dibujo.avisos.join(" | ") : "ninguno"}`);
lineas.push(`Avisos al pasar al plano:`);
for (const a of avisos) lineas.push(`  - ${a}`);
lineas.push(`Recintos (${fijo.recintos.length}):`);
for (const r of fijo.recintos) lineas.push(`  ${r.codigo.padEnd(7)} ${r.nombre.padEnd(20)} ${r.m2} m²`);
for (const p of PIEZAS) if (!fijo.recintos.some((r) => r.codigo === p.codigo && r.nombre === p.nombre)) fallas.push(`Falta el recinto ${p.codigo} ${p.nombre}`);
lineas.push(`Elementos por capa:`);
for (const c of fijo.capas) {
  const tipos = new Map<string, number>();
  for (const e of c.elementos) tipos.set(e.tipo ?? (e.forma === "linea" ? "(línea)" : "(sólido)"), (tipos.get(e.tipo ?? (e.forma === "linea" ? "(línea)" : "(sólido)")) ?? 0) + 1);
  lineas.push(`  ${c.id}: ${c.elementos.length} · ${[...tipos].map(([t, k]) => `${t} ${k}`).join(", ")}`);
}
// Cada equipo dibujado: el elemento de equipo más cercano a su punto, con su tipo y su recinto.
const equipos = fijo.capas.flatMap((c) => c.elementos.filter((e) => e.forma === "poligono" && e.tipo).map((e) => ({ capa: c.id, e })));
const centroDe = (ps: { x: number; y: number }[]) => ({ x: ps.reduce((s, p) => s + p.x, 0) / ps.length, y: ps.reduce((s, p) => s + p.y, 0) / ps.length });
lineas.push(`Equipos dibujados vs leídos (${esperados.length}):`);
const usados = new Set<unknown>();
// El plano va en metros con x a la derecha e y hacia abajo, corrido a su caja: se ubica con el acceso (0, 0 en el CAD).
const acceso = fijo.recintos.find((r) => r.codigo === "ACC-01")!;
const dx = Math.min(...acceso.poligono.map((p) => p.x));
const y0 = Math.max(...acceso.poligono.map((p) => p.y));
const aPlano = (x: number, y: number) => ({ x: x + dx, y: y0 - y });
for (const q0 of esperados) {
  const q = { ...q0, ...aPlano(q0.x, q0.y) };
  let mejor: (typeof equipos)[number] | null = null;
  let dmin = 0.25;
  for (const k of equipos) {
    if (usados.has(k.e)) continue;
    const c = centroDe(k.e.puntos);
    const dd = Math.hypot(c.x - q.x, c.y - q.y);
    if (dd < dmin) {
      dmin = dd;
      mejor = k;
    }
  }
  if (!mejor) {
    fallas.push(`No se leyó ${q.bloque} (${q.capa}) en ${q0.x}, ${q0.y}`);
    continue;
  }
  usados.add(mejor.e);
  const recintos = (mejor.e.recintos ?? []).map((id) => porCodigo.get(id) ?? id);
  const ok = recintos.length === 1 && recintos[0] === q.recinto;
  if (!ok) fallas.push(`${q.bloque} en ${q0.x}, ${q0.y}: esperaba ${q.recinto}, quedó en ${recintos.join(", ") || "ningún recinto"}`);
  lineas.push(`  ${ok ? "ok " : "MAL"} ${q.bloque.padEnd(27)} → ${mejor.capa.padEnd(9)} ${String(mejor.e.tipo).padEnd(30)} ${recintos.join(", ")}`);
}
const sinDibujo = equipos.filter((k) => !usados.has(k.e));
if (sinDibujo.length) fallas.push(`${sinDibujo.length} equipos leídos que no se dibujaron como equipo: ${sinDibujo.map((k) => `${k.e.tipo} ${JSON.stringify(centroDe(k.e.puntos))}`).join("; ")}`);
// Redes: cada línea de instalaciones tiene tipo y al menos un recinto.
const redes = fijo.capas.filter((c) => ["electrica", "sanitaria", "gas", "clima"].includes(c.id)).flatMap((c) => c.elementos.filter((e) => e.forma === "linea").map((e) => ({ capa: c.id, e })));
const sinRecinto = redes.filter((k) => !(k.e.recintos ?? []).length);
lineas.push(`Redes: ${redes.length} líneas; sin recinto: ${sinRecinto.length}`);
for (const k of sinRecinto) fallas.push(`Red ${k.capa} ${k.e.tipo} sin recinto`);
lineas.push(fallas.length ? `FALLAS (${fallas.length}):\n  ${fallas.join("\n  ")}` : "Sin fallas: cada equipo cayó en su recinto.");
if (conCarpeta) writeFileSync(join(salida, "informe-lectura.txt"), lineas.join("\n") + "\n");
console.log(lineas.join("\n"));
process.exitCode = fallas.length ? 1 : 0;
