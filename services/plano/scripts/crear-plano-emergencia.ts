/**
 * Planta calcada de la foto del plano de emergencia del edificio real de la demo (hall con salas de clases,
 * núcleo de baños y escalera, galería curva, foyer y auditorio). La foto no trae escala: se tomó 1 px de la foto
 * = 4 cm, por las sillas (≈ 10 px = 0,40 m), las mesas (≈ 15 px = 0,60 m) y las puertas (≈ 22 px = 0,90 m).
 * No se corrigió la perspectiva: los tabiques entre salas salen paralelos y el borde azul del marco sale horizontal,
 * así que la foto está casi de frente. Lo que queda fuera de la foto (resto del auditorio, foyer y salas) no se dibuja.
 *
 * Capas: muros, tabiques, vidrios, puertas, pilares y pantallas, escaleras, recintos con nombre y código, mobiliario,
 * y una capa de seguridad por tema: extintores, red húmeda, tablero eléctrico (riesgo eléctrico), salidas, vías de
 * evacuación y punto de encuentro. La esquina del círculo verde (donde se tomará la foto de la demo) es un recinto
 * propio: «Esquina foto demo» (ESQ-01), en la esquina noroeste de la Sala 4, junto a la pantalla de hormigón.
 *
 * Lo pasa por el lector CAD de MODUAR (`leerArchivoCad` + `planoDesdeCad`) y revisa que estén los 20 recintos y que cada
 * equipo de seguridad caiga en el suyo (sale con error si no). Deja `ejemplos/plano-emergencia.dxf` y su plano
 * `ejemplos/plano-emergencia.json`; con una carpeta, los deja ahí con un informe y una copia `.dxf.txt`.
 *   node scripts/crear-plano-emergencia.ts [carpeta]
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { leerArchivoCad } from "../src/cad/leer.ts";
import { planoDesdeCad } from "../src/cad/a-plano.ts";
import { Dxf } from "../test/dxf-sintetico.ts";

const conCarpeta = process.argv[2] !== undefined;
const salida = conCarpeta ? resolve(process.argv[2]!) : new URL("../ejemplos", import.meta.url).pathname;
mkdirSync(salida, { recursive: true });

// ── De píxeles de la foto a metros (y hacia arriba, como en CAD) ─────────────────────────────────
const S = 0.04;
const V0 = 1200;
type Px = [number, number];
type M = [number, number];
const P = ([u, v]: Px): M => [Math.round(u * S * 1000) / 1000, Math.round((V0 - v) * S * 1000) / 1000];
const Ps = (ps: Px[]) => ps.map(P);

const d = new Dxf({ insunits: 6 })
  .capa("A-MUROS", 7)
  .capa("A-TABIQUES", 7)
  .capa("A-VIDRIOS", 4)
  .capa("A-PUERTAS", 3)
  .capa("S-PILARES", 7)
  .capa("A-ESCALERAS", 8)
  .capa("A-PROYECCIONES", 9)
  .capa("RECINTOS", 8)
  .capa("TEXTOS", 7)
  .capa("MOBILIARIO", 8)
  .capa("E-TABLERO", 1)
  .capa("SEG-EXTINTORES-INCENDIO", 1)
  .capa("SEG-INCENDIO-RED-HUMEDA", 1)
  .capa("SEG-SALIDAS", 3)
  .capa("SEG-EVACUACION", 3)
  .capa("SEG-PUNTO-ENCUENTRO", 3)
  .capa("SEG-SENALETICA", 1);

// ── Bloques (base al centro) ─────────────────────────────────────────────────────────────────────
const caja = (b: Dxf, w: number, h: number) => b.rectangulo("0", -w / 2, -h / 2, w, h);
d.bloque("PUERTA-90", [0, 0], (b) => b.linea("0", 0, 0, 0, 0.9).arco("0", 0, 0, 0.9, 0, 90));
d.bloque("EXTINTOR PQS 6 KG", [0, 0], (b) => b.circulo("0", 0, 0, 0.16).rectangulo("0", -0.05, 0.16, 0.1, 0.08));
d.bloque("GABINETE RED HUMEDA", [0, 0], (b) => caja(b, 0.8, 0.3).circulo("0", -0.15, 0, 0.11).linea("0", 0.15, -0.12, 0.15, 0.12));
d.bloque("TABLERO ELECTRICO", [0, 0], (b) => caja(b, 0.6, 0.2).linea("0", -0.3, -0.1, 0.3, 0.1));
d.bloque("SENAL RIESGO ELECTRICO", [0, 0], (b) => b.polilinea("0", [[-0.3, -0.26], [0.3, -0.26], [0, 0.26]], true).polilinea("0", [[0.04, 0.12], [-0.06, -0.02], [0.05, -0.02], [-0.04, -0.17]]));
d.bloque("SALIDA DE EMERGENCIA", [0, 0], (b) => caja(b, 0.9, 0.45).polilinea("0", [[-0.3, 0], [0.25, 0], [0.12, 0.12]]).linea("0", 0.25, 0, 0.12, -0.12));
d.bloque("FLECHA EVACUACION", [0, 0], (b) => b.polilinea("0", [[-0.6, 0.08], [0.25, 0.08], [0.25, 0.22], [0.6, 0], [0.25, -0.22], [0.25, -0.08], [-0.6, -0.08]], true));
d.bloque("PUNTO DE ENCUENTRO", [0, 0], (b) => b.circulo("0", 0, 0, 1.2).polilinea("0", [[-0.45, -0.6], [0, 0.6], [0.45, -0.6]]).linea("0", -0.25, -0.1, 0.25, -0.1));
d.bloque("SILLA", [0, 0], (b) => b.circulo("0", 0, 0, 0.2));

// ── Ayudas de geometría ──────────────────────────────────────────────────────────────────────────
const sub = (a: M, b: M): M => [a[0] - b[0], a[1] - b[1]];
const len = (a: M) => Math.hypot(a[0], a[1]);
/** Muro recto como contorno cerrado de su espesor, alargado medio espesor en cada punta para que las juntas cierren. */
function franja(capa: string, a: M, b: M, e: number) {
  const v = sub(b, a);
  const l = len(v);
  if (l < 0.02) return;
  const ux = v[0] / l;
  const uy = v[1] / l;
  const nx = -uy * (e / 2);
  const ny = ux * (e / 2);
  const ext = e / 2;
  const a2: M = [a[0] - ux * ext, a[1] - uy * ext];
  const b2: M = [b[0] + ux * ext, b[1] + uy * ext];
  d.polilinea(capa, [[a2[0] + nx, a2[1] + ny], [b2[0] + nx, b2[1] + ny], [b2[0] - nx, b2[1] - ny], [a2[0] - nx, a2[1] - ny]], true);
}
/** Muro por una polilínea de la foto, con vanos [desde, hasta] en metros a lo largo de cada tramo (índice del tramo). */
function muro(capa: string, ps: Px[], e: number, vanos: Record<number, [number, number][]> = {}) {
  const ms = Ps(ps);
  for (let i = 0; i < ms.length - 1; i++) {
    const a = ms[i]!;
    const b = ms[i + 1]!;
    const l = len(sub(b, a));
    const u: M = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    const at = (t: number): M => [a[0] + u[0] * t, a[1] + u[1] * t];
    let desde = 0;
    for (const [v0, v1] of [...(vanos[i] ?? [])].sort((p, q) => p[0] - q[0])) {
      if (v0 > desde) franja(capa, at(desde), at(v0), e);
      desde = Math.max(desde, v1);
    }
    if (desde < l) franja(capa, at(desde), at(l), e);
  }
}
/** Puerta de una hoja en un muro de la foto: bisagra a `t0` m del punto `a` del tramo a→b, abre hacia la izquierda (lado 1) o la derecha (-1). */
function puerta(a: Px, b: Px, t0: number, ancho = 0.9, lado = 1) {
  const A = P(a);
  const B = P(b);
  const l = len(sub(B, A));
  const u: M = [(B[0] - A[0]) / l, (B[1] - A[1]) / l];
  const ang = (Math.atan2(u[1], u[0]) * 180) / Math.PI;
  const s = ancho / 0.9;
  if (lado > 0) d.insertar("A-PUERTAS", "PUERTA-90", A[0] + u[0] * t0, A[1] + u[1] * t0, { giro: ang, escala: [s, s] });
  else d.insertar("A-PUERTAS", "PUERTA-90", A[0] + u[0] * (t0 + ancho), A[1] + u[1] * (t0 + ancho), { giro: ang + 180, escala: [s, s] });
}
const solido = (capa: string, ps: Px[]) => d.polilinea(capa, Ps(ps), true);

// ── Arquitectura ─────────────────────────────────────────────────────────────────────────────────
// Auditorio (arriba a la izquierda): muro grueso hacia el foyer.
muro("A-MUROS", [[0, 262], [335, 0]], 0.4);
// Muro norte del pasillo poniente (foyer al norte).
muro("A-MUROS", [[0, 272], [290, 345]], 0.3);
// Muro curvo grueso entre el foyer y la galería, y el muro de la sala del extremo norte.
muro("A-MUROS", [[310, 292], [323, 277], [350, 250], [400, 220], [450, 205], [500, 200], [540, 196], [797, 192], [880, 190], [880, 0]], 0.35);
// Bodega del extremo nororiente de la galería.
muro("A-MUROS", [[797, 192], [797, 300]], 0.3);
muro("A-TABIQUES", [[797, 300], [880, 300], [880, 190]], 0.15, { 0: [[0.6, 1.5]] });
puerta([797, 300], [880, 300], 0.6, 0.9, -1);
// Fachada oriente de vidrio (galería) y su continuación hasta el núcleo.
muro("A-VIDRIOS", [[880, 300], [882, 368], [786, 557], [780, 568]], 0.15);
// Escalera de emergencia (caja junto a la fachada oriente), puerta desde la galería.
muro("A-TABIQUES", [[878, 372], [800, 372], [790, 445], [840, 450]], 0.15, { 1: [[0.6, 1.6]] });
puerta([800, 372], [790, 445], 0.6, 1.0, 1);

// Núcleo de baños y escalera (en diagonal): contorno, espina central y divisiones.
const NUCLEO: Px[] = [[338, 349], [780, 568], [752, 640], [709, 656], [687, 701], [265, 496], [338, 349]];
muro("A-MUROS", NUCLEO, 0.25, {
  0: [[4.3, 5.2], [13.8, 14.7]], // puertas de los baños, desde la galería
  4: [[8.2, 9.8]], // entrada a la escalera desde el hall
  5: [[2.4, 3.3]], // puerta del antebaño, desde el pasillo poniente
});
puerta([338, 349], [780, 568], 4.3, 0.9, -1);
puerta([338, 349], [780, 568], 13.8, 0.9, -1);
puerta([265, 496], [338, 349], 2.4, 0.9, -1);
muro("A-MUROS", [[752, 640], [709, 656]], 0.25, {}); // ya va en el contorno; refuerzo de la puerta del aseo
muro("A-TABIQUES", [[306, 414], [545, 520], [738, 605]], 0.2); // espina: baños al norte, escalera al sur
muro("A-TABIQUES", [[545, 452], [545, 520]], 0.15); // entre los dos baños
muro("A-TABIQUES", [[430, 469], [430, 578]], 0.15, { 0: [[1.6, 2.5]] }); // antebaño | escalera
puerta([430, 469], [430, 578], 1.6, 0.9, 1);
muro("A-TABIQUES", [[590, 540], [590, 658]], 0.15); // escalera | aseo
// Cubículos de los baños (tabiquería liviana hacia la espina).
for (const [x0, x1, n] of [[350, 535, 7], [555, 770, 8]] as const) {
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    const yTop = 349 + (x - 338) * 0.4955;
    const ySp = 428 + (x - 338) * 0.443;
    const ab = yTop + (ySp - yTop) * 0.55;
    d.linea("A-TABIQUES", ...P([x, ab]), ...P([x, ySp]));
  }
}

// Pantallas de hormigón y pilares (negro macizo en la foto).
solido("S-PILARES", [[100, 643], [127, 660], [50, 750], [30, 733]]); // PA, entre la Sala 1 y la Sala 2
solido("S-PILARES", [[234, 752], [259, 765], [201, 852], [180, 840]]); // PB, Sala 2 | Sala 3
solido("S-PILARES", [[360, 852], [397, 852], [397, 932], [360, 932]]); // PC, Sala 3 | Sala 4: la del círculo verde
solido("S-PILARES", [[561, 844], [595, 844], [595, 948], [561, 948]]); // PD, Sala 4 | Sala 5
solido("S-PILARES", [[745, 857], [768, 857], [768, 930], [745, 930]]); // PE, Sala 5 | Sala 6
solido("S-PILARES", [[709, 656], [722, 662], [664, 774], [645, 764], [687, 701]]); // aleta del núcleo con la red húmeda
solido("S-PILARES", [[740, 563], [782, 570], [760, 642], [726, 630]]); // remate oriente del núcleo
solido("S-PILARES", [[40, 236], [80, 240], [78, 280], [42, 278]]); // pilar del pasillo poniente
solido("S-PILARES", [[0, 498], [25, 500], [25, 540], [0, 540]]); // pilar de la Sala 1
for (const [u, v] of [[480, 285], [654, 290], [822, 347]] as const) solido("S-PILARES", [[u - 14, v - 14], [u + 14, v - 14], [u + 14, v + 14], [u - 14, v + 14]]); // pilares de la galería
for (const [u0, v0] of [[530, 1068], [595, 1060], [768, 1035]] as const) {
  // shafts (cuadros con X) en la fachada sur
  solido("S-PILARES", [[u0, v0], [u0 + 30, v0 - 5], [u0 + 32, v0 + 20], [u0 + 2, v0 + 25]]);
  d.linea("S-PILARES", ...P([u0, v0]), ...P([u0 + 32, v0 + 20])).linea("S-PILARES", ...P([u0 + 30, v0 - 5]), ...P([u0 + 2, v0 + 25]));
}

// Fachada sur (muro grueso) y hall: fachada oriente de vidrio con la salida de emergencia hacia el punto de encuentro.
muro("A-MUROS", [[0, 990], [45, 1020], [62, 1058], [96, 1072], [237, 1138], [250, 1136], [450, 1113], [880, 1030], [904, 1025]], 0.35);
muro("A-VIDRIOS", [[752, 640], [800, 856]], 0.15, { 0: [[2.8, 4.6]] });
puerta([752, 640], [800, 856], 2.8, 0.9, -1);
puerta([752, 640], [800, 856], 3.7, 0.9, 1);

// Bordes del hall hacia las salas (tabiques con puertas) y tabiques entre salas.
muro("A-TABIQUES", [[28, 522], [30, 563], [90, 582], [88, 610], [122, 655]], 0.12, { 1: [[1.0, 1.9]] });
puerta([30, 563], [90, 582], 1.0, 0.9, 1);
muro("A-TABIQUES", [[137, 673], [153, 687], [200, 747], [234, 752]], 0.12, { 0: [[0, 0.82]] });
puerta([137, 673], [153, 687], 0, 0.82, 1);
muro("A-TABIQUES", [[0, 525], [28, 522]], 0.12);
muro("A-TABIQUES", [[259, 765], [338, 786], [380, 818], [561, 871]], 0.12, { 1: [[0.25, 1.15]], 2: [[1.7, 2.6]] });
puerta([338, 786], [380, 818], 0.25, 0.9, 1);
puerta([380, 818], [561, 871], 1.7, 0.9, 1);
muro("A-TABIQUES", [[380, 818], [379, 852]], 0.12);
muro("A-TABIQUES", [[595, 858], [745, 858]], 0.12, { 0: [[3.12, 4.2]] });
puerta([595, 858], [745, 858], 3.12, 1.0, 1);
muro("A-TABIQUES", [[768, 856], [904, 855]], 0.12, { 0: [[0.88, 1.8]] });
puerta([768, 856], [904, 855], 0.88, 0.9, 1);
muro("A-TABIQUES", [[190, 846], [62, 1022]], 0.12); // Sala 2 | Sala 3
muro("A-TABIQUES", [[372, 932], [343, 1125]], 0.12); // Sala 3 | Sala 4
muro("A-TABIQUES", [[578, 948], [583, 1087]], 0.12); // Sala 4 | Sala 5
muro("A-TABIQUES", [[757, 930], [760, 1053]], 0.12); // Sala 5 | Sala 6

// Escaleras: la del núcleo (dos tramos) y la de emergencia; gradería de la galería como proyección.
{
  const a = 0.443;
  for (let i = 0; i <= 12; i++) {
    const x = 445 + i * 11;
    const yS = 428 + (x - 338) * a;
    const yB = 496 + (x - 265) * 0.499;
    const m = (yS + yB) / 2;
    d.linea("A-ESCALERAS", ...P([x, yS + 4]), ...P([x, m - 3])).linea("A-ESCALERAS", ...P([x, m + 3]), ...P([x, yB - 4]));
  }
  d.linea("A-ESCALERAS", ...P([445, 428 + 107 * a + 0.5 * (496 + 180 * 0.499 - 428 - 107 * a)]), ...P([577, 428 + 239 * a + 0.5 * (496 + 312 * 0.499 - 428 - 239 * a)]));
}
for (let i = 0; i <= 8; i++) {
  const t = i / 8;
  d.linea("A-ESCALERAS", ...P([806 + 50 * t, 376 + 4 * t]), ...P([796 + 40 * t, 440 + 6 * t]));
}
d.polilinea("A-PROYECCIONES", Ps([[440, 252], [565, 247], [660, 257], [755, 280], [840, 305], [904, 345]]));
d.polilinea("A-PROYECCIONES", Ps([[440, 325], [585, 370], [700, 395], [820, 430]]));
for (let i = 0; i <= 11; i++) {
  const u = 590 + i * 10;
  d.linea("A-PROYECCIONES", ...P([u, 300 + i * 1.5]), ...P([u - 6, 365 + i * 1.5]));
}
d.polilinea("A-PROYECCIONES", Ps([[95, 262], [120, 200], [180, 120], [280, 60], [345, 30]]));

// ── Recintos ─────────────────────────────────────────────────────────────────────────────────────
interface Pieza {
  nombre: string;
  codigo: string;
  ps: Px[];
  rotulo?: Px;
}
const PIEZAS: Pieza[] = [
  { nombre: "Auditorio", codigo: "AUD-01", ps: [[0, 0], [335, 0], [0, 262]], rotulo: [70, 90] },
  { nombre: "Foyer", codigo: "FOY-01", ps: [[335, 0], [880, 0], [880, 190], [540, 196], [500, 200], [450, 205], [400, 220], [350, 250], [323, 277], [310, 292], [290, 345], [0, 272], [0, 262]], rotulo: [560, 90] },
  { nombre: "Bodega", codigo: "BOD-01", ps: [[797, 192], [880, 190], [880, 300], [797, 300]], rotulo: [810, 255] },
  { nombre: "Galería", codigo: "GAL-01", ps: [[338, 349], [290, 345], [310, 292], [323, 277], [350, 250], [400, 220], [450, 205], [500, 200], [540, 196], [797, 192], [797, 300], [880, 300], [880, 368], [878, 372], [800, 372], [790, 445], [840, 450], [786, 557], [780, 568]], rotulo: [600, 410] },
  { nombre: "Escalera de emergencia", codigo: "ESC-02", ps: [[800, 372], [878, 372], [840, 450], [790, 445]], rotulo: [800, 420] },
  { nombre: "Baños 1", codigo: "BÑ-01".replace("Ñ", "N"), ps: [[338, 349], [545, 452], [545, 520], [306, 414]], rotulo: [420, 425] },
  { nombre: "Baños 2", codigo: "BN-02", ps: [[545, 452], [780, 568], [760, 618], [738, 605], [545, 520]], rotulo: [630, 525] },
  { nombre: "Antebaño", codigo: "ANT-01", ps: [[306, 414], [430, 469], [430, 578], [265, 496]], rotulo: [330, 490] },
  { nombre: "Escalera", codigo: "ESC-01", ps: [[430, 469], [590, 540], [590, 658], [430, 578]], rotulo: [470, 565] },
  { nombre: "Aseo", codigo: "ASE-01", ps: [[590, 540], [738, 605], [760, 618], [752, 640], [709, 656], [687, 701], [590, 658]], rotulo: [615, 620] },
  { nombre: "Pasillo poniente", codigo: "PAS-01", ps: [[0, 272], [290, 345], [338, 349], [265, 496], [28, 522], [0, 525]], rotulo: [70, 400] },
  {
    nombre: "Hall central",
    codigo: "HALL-01",
    ps: [[265, 496], [687, 701], [709, 656], [752, 640], [800, 856], [768, 856], [768, 857], [745, 857], [745, 858], [595, 858], [595, 844], [561, 844], [561, 871], [468, 844], [388, 821], [380, 818], [338, 786], [259, 765], [234, 752], [200, 747], [153, 687], [137, 673], [127, 660], [122, 655], [88, 610], [90, 582], [30, 563], [28, 522]],
    rotulo: [420, 740],
  },
  { nombre: "Sala 1", codigo: "S-101", ps: [[0, 525], [28, 522], [30, 563], [90, 582], [88, 610], [122, 655], [127, 660], [50, 750], [30, 733], [0, 748]], rotulo: [10, 640] },
  { nombre: "Sala 2", codigo: "S-102", ps: [[0, 748], [30, 733], [50, 750], [127, 660], [137, 673], [153, 687], [200, 747], [234, 752], [180, 840], [190, 846], [62, 1022], [45, 1020], [0, 990]], rotulo: [40, 860] },
  { nombre: "Sala 3", codigo: "S-103", ps: [[259, 765], [338, 786], [380, 818], [379, 852], [397, 852], [397, 932], [372, 932], [343, 1125], [250, 1136], [237, 1138], [96, 1072], [62, 1058], [62, 1022], [190, 846], [180, 840], [234, 752]], rotulo: [230, 960] },
  { nombre: "Esquina foto demo", codigo: "ESQ-01", ps: [[380, 818], [468, 844], [468, 945], [397, 945], [397, 852], [379, 852]], rotulo: [405, 890] },
  { nombre: "Sala 4", codigo: "S-104", ps: [[468, 844], [561, 871], [561, 948], [578, 948], [583, 1087], [450, 1113], [343, 1125], [372, 932], [397, 932], [397, 945], [468, 945]], rotulo: [440, 1030] },
  { nombre: "Sala 5", codigo: "S-105", ps: [[595, 858], [745, 858], [745, 930], [757, 930], [760, 1053], [583, 1087], [578, 948], [561, 948], [561, 844], [595, 844]], rotulo: [610, 960] },
  { nombre: "Sala 6", codigo: "S-106", ps: [[745, 857], [768, 856], [904, 855], [904, 1025], [760, 1053], [757, 930], [745, 930]], rotulo: [780, 940] },
  { nombre: "Punto de encuentro A", codigo: "PE-01", ps: [[800, 560], [904, 560], [904, 680], [826, 680]], rotulo: [828, 578] },
];
const area = (ps: M[]) => Math.abs(ps.reduce((s, p, i) => s + p[0] * ps[(i + 1) % ps.length]![1] - ps[(i + 1) % ps.length]![0] * p[1], 0)) / 2;
for (const p of PIEZAS) {
  const ms = Ps(p.ps);
  d.polilinea("RECINTOS", ms, true);
  const [tx, ty] = P(p.rotulo!);
  const a = area(ms);
  const alto = a > 60 ? 0.45 : a > 8 ? 0.3 : 0.22;
  d.texto("TEXTOS", tx, ty, alto, p.nombre).texto("TEXTOS", tx, ty - alto * 1.5, alto * 0.75, p.codigo).texto("TEXTOS", tx, ty - alto * 2.8, alto * 0.7, `${a.toFixed(1).replace(".", ",")} m2`);
}
d.texto("TEXTOS", 0.5, -1.4, 0.6, "PLANO DE EMERGENCIA CALCADO DE FOTO · PLANTA DE SALAS · ESCALA APROX. 1 px = 4 cm");
d.texto("TEXTOS", 0.5, -2.2, 0.3, "Medidas estimadas por sillas, mesas y puertas. El dibujo sigue fuera de la foto (auditorio, foyer y salas). Esquina del círculo verde: ESQ-01.");

// ── Mobiliario (se omite al pasar al plano; queda para que el dibujo se lea) ──────────────────────
/** Fila de mesas de 0,6 m de fondo de a → b, con sillas cada 0,6 m a un lado (1) o a los dos (2). */
function fila(a: Px, b: Px, lados: 1 | 2 | -1 = 1) {
  const A = P(a);
  const B = P(b);
  franja("MOBILIARIO", A, B, 0.55);
  const l = len(sub(B, A));
  const u: M = [(B[0] - A[0]) / l, (B[1] - A[1]) / l];
  const n: M = [-u[1], u[0]];
  const k = Math.floor(l / 0.62);
  for (let i = 0; i < k; i++) {
    const t = 0.31 + i * 0.62;
    for (const s of lados === 2 ? [1, -1] : [lados]) d.insertar("MOBILIARIO", "SILLA", A[0] + u[0] * t + n[0] * 0.5 * s, A[1] + u[1] * t + n[1] * 0.5 * s);
  }
}
// Sala 1 y Sala 2: mesas en U.
fila([5, 600], [80, 640], -1);
fila([80, 640], [20, 715], 1);
fila([20, 755], [120, 700], 1);
fila([120, 700], [175, 790], 1);
fila([175, 790], [80, 975], 1);
fila([40, 790], [110, 780], -1);
fila([60, 830], [140, 790], 2);
fila([40, 900], [120, 850], 2);
// Sala 3: filas en abanico desde el hall.
fila([255, 830], [335, 860], -1);
fila([250, 835], [150, 1010], 1);
fila([300, 880], [240, 1060], 2);
fila([335, 885], [300, 1075], 2);
// Sala 4.
fila([405, 955], [380, 1085], 1);
fila([440, 905], [420, 1080], 2);
fila([485, 885], [485, 1060], 2);
fila([525, 885], [530, 1050], -1);
// Sala 5 y Sala 6.
fila([640, 895], [700, 880], -1);
fila([650, 910], [665, 990], 1);
fila([610, 935], [625, 1010], 1);
fila([790, 905], [904, 902], -1);
fila([800, 985], [880, 970], 1);
// Auditorio: butacas en hileras paralelas al muro.
for (let i = 0; i < 9; i++) {
  const o = 22 + i * 26;
  const a: Px = [Math.max(0, 0 - o * 0.6), 262 - o * 1.28];
  const b: Px = [335 - o * 1.28 * 0.78, 0];
  if (a[1] > 10) d.polilinea("MOBILIARIO", Ps([[0, a[1]], b]));
}
// Hall: sillones, mesas y pisos.
for (const [u, v] of [[188, 578], [208, 566], [222, 590], [200, 606], [232, 612]] as const) d.circulo("MOBILIARIO", ...P([u, v]), 0.25);
for (const r of [
  [[318, 568], [340, 568], [330, 612], [310, 608]],
  [[362, 580], [378, 582], [372, 620], [356, 618]],
  [[400, 590], [420, 592], [410, 640], [392, 636]],
  [[330, 625], [355, 628], [350, 645], [326, 642]],
  [[514, 692], [534, 694], [530, 710], [510, 708]],
  [[558, 676], [592, 682], [588, 708], [554, 702]],
  [[525, 730], [575, 740], [570, 765], [520, 755]],
  [[420, 660], [478, 672], [472, 698], [416, 686]],
] as Px[][])
  d.polilinea("MOBILIARIO", Ps(r), true);

// ── Seguridad: equipos en su lugar (donde la foto pone el ícono, contra el muro más cercano) ──────────
interface Equipo {
  capa: string;
  bloque: string;
  px: Px;
  recinto: string;
  giro?: number;
  rotulo?: string;
}
const EQUIPOS: Equipo[] = [
  { capa: "SEG-EXTINTORES-INCENDIO", bloque: "EXTINTOR PQS 6 KG", px: [48, 985], recinto: "S-102", rotulo: "EXT 1" },
  { capa: "SEG-EXTINTORES-INCENDIO", bloque: "EXTINTOR PQS 6 KG", px: [275, 1110], recinto: "S-103", rotulo: "EXT 2" },
  { capa: "SEG-EXTINTORES-INCENDIO", bloque: "EXTINTOR PQS 6 KG", px: [366, 1100], recinto: "S-104", rotulo: "EXT 3" },
  { capa: "SEG-EXTINTORES-INCENDIO", bloque: "EXTINTOR PQS 6 KG", px: [703, 1048], recinto: "S-105", rotulo: "EXT 4" },
  { capa: "SEG-EXTINTORES-INCENDIO", bloque: "EXTINTOR PQS 6 KG", px: [893, 1012], recinto: "S-106", rotulo: "EXT 5" },
  { capa: "SEG-INCENDIO-RED-HUMEDA", bloque: "GABINETE RED HUMEDA", px: [256, 470], recinto: "PAS-01", giro: -63, rotulo: "RED HÚMEDA 1" },
  { capa: "SEG-INCENDIO-RED-HUMEDA", bloque: "GABINETE RED HUMEDA", px: [663, 712], recinto: "HALL-01", giro: -62, rotulo: "RED HÚMEDA 2" },
  { capa: "E-TABLERO", bloque: "TABLERO ELECTRICO", px: [282, 400], recinto: "PAS-01", giro: -63, rotulo: "TABLERO (RIESGO ELÉCTRICO)" },
];
for (const q of EQUIPOS) {
  const [x, y] = P(q.px);
  d.insertar(q.capa, q.bloque, x, y, { giro: q.giro ?? 0 });
  if (q.rotulo) d.texto("SEG-SENALETICA", x + 0.35, y + 0.3, 0.15, q.rotulo);
}
// Señal de riesgo eléctrico junto al tablero.
d.insertar("SEG-SENALETICA", "SENAL RIESGO ELECTRICO", ...P([230, 385]));
// Salidas de emergencia: hall → punto de encuentro (oriente) y galería → escalera de emergencia.
d.insertar("SEG-SALIDAS", "SALIDA DE EMERGENCIA", ...P([790, 730]), { giro: 77 });
d.texto("SEG-SALIDAS", ...P([800, 760]), 0.15, "SALIDA DE EMERGENCIA 1");
d.insertar("SEG-SALIDAS", "SALIDA DE EMERGENCIA", ...P([778, 390]));
d.texto("SEG-SALIDAS", ...P([730, 345]), 0.15, "SALIDA DE EMERGENCIA 2");
// Vías de evacuación: desde las salas por el hall a la salida oriente, y por la galería a la escalera de emergencia.
const via = (ps: Px[]) => d.polilinea("SEG-EVACUACION", Ps(ps));
via([[60, 640], [110, 690], [300, 705], [520, 790], [700, 790], [790, 745]]);
via([[300, 830], [360, 790], [430, 810], [560, 820], [680, 830], [780, 760]]);
via([[690, 850], [730, 800], [790, 740]]);
via([[150, 450], [260, 330], [360, 320], [520, 330], [640, 360], [790, 405]]);
via([[600, 445], [700, 420], [790, 410]]);
for (const [u, v, g] of [[290, 700, -28], [638, 440, 153], [660, 340, -13], [790, 727, 45]] as const) d.insertar("SEG-EVACUACION", "FLECHA EVACUACION", ...P([u, v]), { giro: g });
// Punto de encuentro A (exterior, al oriente).
d.insertar("SEG-PUNTO-ENCUENTRO", "PUNTO DE ENCUENTRO", ...P([868, 600]));
d.texto("SEG-PUNTO-ENCUENTRO", ...P([850, 700]), 0.15, "PUNTO DE ENCUENTRO A");
// Usted está aquí (el alfiler azul de la foto) y el círculo verde de la demo.
d.circulo("SEG-SENALETICA", ...P([415, 888]), 0.25);
d.texto("SEG-SENALETICA", ...P([430, 812]), 0.15, "USTED ESTÁ AQUÍ");
d.circulo("SEG-SENALETICA", ...P([383, 918]), 2.2);
d.texto("SEG-SENALETICA", ...P([300, 985]), 0.15, "ESQUINA DE LA FOTO (DEMO)");

// ── Escribir el DXF en ANSI 1252 ─────────────────────────────────────────────────────────────────
const texto = d.toString().replace("$ACADVER\r\n  1\r\nAC1009\r\n", "$ACADVER\r\n  1\r\nAC1009\r\n  9\r\n$DWGCODEPAGE\r\n  3\r\nANSI_1252\r\n");
const bytes = new Uint8Array(Buffer.from(texto, "latin1"));
const dxf = join(salida, "plano-emergencia.dxf");
writeFileSync(dxf, bytes);
if (conCarpeta) writeFileSync(join(salida, "plano-emergencia.dxf.txt"), bytes); // la app baja los .dxf como .bin

// ── Leerlo con el lector de MODUAR y revisar ─────────────────────────────────────────────────────
const ahora = new Date("2026-12-20T01:30:00Z");
const dibujo = await leerArchivoCad(bytes, {
  empresa_id: "emp-andes",
  obra_id: "obr-emergencia",
  nombre: "plano-emergencia.dxf",
  subido_por: { id: "usr-oficina", nombre: "Oficina técnica" },
  ahora,
});
const { plano, avisos, capas } = planoDesdeCad(dibujo, { obra_id: "obr-emergencia" }, { ahora });
let n = 0;
const ids = new Map<string, string>();
for (const r of plano.recintos) ids.set(r.id, `rec-${r.codigo.toLowerCase()}`);
const fijo = {
  ...plano,
  id: "pla-emergencia",
  recintos: plano.recintos.map((r) => ({ ...r, id: ids.get(r.id)! })),
  capas: plano.capas.map((c) => ({ ...c, elementos: c.elementos.map((e) => ({ ...e, id: `${c.id}-${++n}`, ...(e.recintos ? { recintos: e.recintos.map((x) => ids.get(x) ?? x) } : {}) })) })),
};
writeFileSync(join(salida, "plano-emergencia.json"), JSON.stringify(fijo, null, 1) + "\n");

const lineas: string[] = [];
const fallas: string[] = [];
lineas.push(`DXF: plano-emergencia.dxf (${bytes.length} bytes, ${dibujo.entidades} entidades, ${dibujo.capas.length} capas, ${dibujo.unidades}, ${dibujo.ancho} × ${dibujo.largo} m)`);
lineas.push(`Avisos del lector: ${dibujo.avisos.length ? dibujo.avisos.join(" | ") : "ninguno"}`);
lineas.push(`Avisos al pasar al plano:`);
for (const a of avisos) lineas.push(`  - ${a}`);
lineas.push(`Capas y destino:`);
for (const c of capas) lineas.push(`  ${c.nombre.padEnd(26)} → ${c.destino.padEnd(12)} ${c.elementos}`);
lineas.push(`Recintos (${fijo.recintos.length}):`);
for (const r of fijo.recintos) lineas.push(`  ${r.codigo.padEnd(8)} ${r.nombre.padEnd(24)} ${r.m2} m²`);
for (const p of PIEZAS) if (!fijo.recintos.some((r) => r.codigo === p.codigo && r.nombre === p.nombre)) fallas.push(`Falta el recinto ${p.codigo} ${p.nombre}`);
lineas.push(`Elementos por capa:`);
for (const c of fijo.capas) {
  const tipos = new Map<string, number>();
  for (const e of c.elementos) {
    const t = e.tipo ?? (e.forma === "linea" ? "(línea)" : "(sólido)");
    tipos.set(t, (tipos.get(t) ?? 0) + 1);
  }
  lineas.push(`  ${c.id}: ${c.elementos.length} · ${[...tipos].map(([t, k]) => `${t} ${k}`).join(", ")}`);
}
// Equipos de seguridad: el elemento con tipo más cercano a cada uno y su recinto.
const porCodigo = new Map(fijo.recintos.map((r) => [r.id, r.codigo]));
const equipos = fijo.capas.flatMap((c) => c.elementos.filter((e) => e.forma === "poligono" && e.tipo).map((e) => ({ capa: c.id, e })));
const centro = (ps: { x: number; y: number }[]) => ({ x: ps.reduce((s, p) => s + p.x, 0) / ps.length, y: ps.reduce((s, p) => s + p.y, 0) / ps.length });
// El plano va con y hacia abajo y corrido a su caja: se ubica con un recinto conocido.
const ref = PIEZAS.find((p) => p.codigo === "AUD-01")!;
const refPl = fijo.recintos.find((r) => r.codigo === "AUD-01")!;
const refM = Ps(ref.ps);
const dx = Math.min(...refPl.poligono.map((p) => p.x)) - Math.min(...refM.map((p) => p[0]));
const yTop = Math.min(...refPl.poligono.map((p) => p.y)) + Math.max(...refM.map((p) => p[1]));
lineas.push(`Equipos de seguridad dibujados vs leídos (${EQUIPOS.length}):`);
for (const q of EQUIPOS) {
  const [x, y] = P(q.px);
  const qp = { x: x + dx, y: yTop - y };
  let mejor: (typeof equipos)[number] | null = null;
  let dmin = 0.4;
  for (const k of equipos) {
    const c = centro(k.e.puntos);
    const dd = Math.hypot(c.x - qp.x, c.y - qp.y);
    if (dd < dmin) {
      dmin = dd;
      mejor = k;
    }
  }
  if (!mejor) {
    fallas.push(`No se leyó ${q.bloque} (${q.capa})`);
    lineas.push(`  MAL ${q.bloque} no se leyó`);
    continue;
  }
  const rec = (mejor.e.recintos ?? []).map((id) => porCodigo.get(id) ?? id);
  const ok = rec.length === 1 && rec[0] === q.recinto;
  if (!ok) fallas.push(`${q.bloque} ${q.rotulo}: esperaba ${q.recinto}, quedó en ${rec.join(", ") || "ningún recinto"}`);
  lineas.push(`  ${ok ? "ok " : "MAL"} ${(q.rotulo ?? q.bloque).padEnd(28)} → ${mejor.capa.padEnd(9)} ${String(mejor.e.tipo).padEnd(22)} ${rec.join(", ")}`);
}
lineas.push(fallas.length ? `FALLAS (${fallas.length}):\n  ${fallas.join("\n  ")}` : "Sin fallas: cada recinto existe y cada equipo cayó en su recinto.");
if (conCarpeta) writeFileSync(join(salida, "informe-lectura.txt"), lineas.join("\n") + "\n");
console.log(lineas.join("\n"));
process.exitCode = fallas.length ? 1 : 0;
