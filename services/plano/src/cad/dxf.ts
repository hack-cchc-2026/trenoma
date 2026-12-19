/**
 * Lee un DXF ASCII (dxf-parser, MIT) y lo deja en trazos 2D por capa, listos para dibujar en SVG.
 *
 * - Solo el espacio modelo: lo de las presentaciones (paper space) se salta.
 * - Bloques (INSERT, también en matriz) y cotas (DIMENSION) se expanden con su posición, giro y escala.
 *   Lo que está en la capa "0" dentro de un bloque toma la capa del bloque, como en AutoCAD.
 * - Arcos, círculos, elipses, curvas (SPLINE) y polilíneas con bulge salen en tramos rectos.
 * - Coordenadas: parten en (0, 0) arriba a la izquierda, y hacia abajo, en metros si el archivo dice
 *   sus unidades ($INSUNITS). Los elementos sueltos muy lejos del resto se dejan fuera (y se avisa),
 *   porque si no el dibujo queda como un punto.
 */
import DxfParser from "dxf-parser";
import type { IDxf, IEntity, IPoint } from "dxf-parser";
import type { CapaCad, TextoCad } from "@trenoma/contracts";

export class ErrorCad extends Error {
  readonly detalles: string[];
  constructor(message: string, detalles: string[] = []) {
    super(message);
    this.name = "ErrorCad";
    this.detalles = detalles;
  }
}

/** Topes para que un plano enorme no tumbe el servicio ni el navegador. */
export const MAX_PUNTOS = 400_000;
export const MAX_TEXTOS = 20_000;
/** 3.25 · Tope de símbolos (bloques insertados) que se guardan por elemento del dibujo. */
export const MAX_SIMBOLOS = 20_000;
const MAX_PROFUNDIDAD = 8;
/**
 * Topes mientras se expanden los bloques: un bloque en matriz dentro de otro en matriz multiplica las copias
 * (40×40 dentro de 40×40 son 2,5 millones), y un DXF de 1 KB llegaba a usar 820 MB antes del corte final.
 * Se deja de expandir al pasar estos topes y se avisa; el corte fino por MAX_PUNTOS se hace después.
 */
export const MAX_PUNTOS_EXPANDIDOS = Math.round(MAX_PUNTOS * 1.5);
export const MAX_TEXTOS_EXPANDIDOS = Math.round(MAX_TEXTOS * 1.5);
export const MAX_INSERCIONES = 200_000;

export interface DibujoLeido {
  capas: CapaCad[];
  unidades: string;
  en_metros: boolean;
  ancho: number;
  largo: number;
  entidades: number;
  avisos: string[];
  /** $ACADVER del encabezado, por ejemplo "AC1032". */
  acadver: string | null;
}

/** [a, b, c, d, e, f]: x' = a·x + c·y + e, y' = b·x + d·y + f. */
type Matriz = [number, number, number, number, number, number];
const IDENTIDAD: Matriz = [1, 0, 0, 1, 0, 0];

function multiplicar(m: Matriz, n: Matriz): Matriz {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}
const mover = (x: number, y: number): Matriz => [1, 0, 0, 1, x, y];
const escalar = (x: number, y: number): Matriz => [x, 0, 0, y, 0, 0];
const girar = (rad: number): Matriz => [Math.cos(rad), Math.sin(rad), -Math.sin(rad), Math.cos(rad), 0, 0];

const UNIDADES: Record<number, { nombre: string; metros: number }> = {
  1: { nombre: "pulgadas", metros: 0.0254 },
  2: { nombre: "pies", metros: 0.3048 },
  4: { nombre: "mm", metros: 0.001 },
  5: { nombre: "cm", metros: 0.01 },
  6: { nombre: "m", metros: 1 },
  14: { nombre: "dm", metros: 0.1 },
};

/** Texto del archivo: decodifica UTF-8 y, si no es UTF-8 válido, la página de códigos de Windows (DXF anteriores a 2007). */
export function decodificarDxf(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/** Saca los códigos de formato de TEXT y MTEXT. Devuelve una línea por cada salto de párrafo. */
export function limpiarTexto(crudo: string): string[] {
  const t = crudo
    .replace(/\\U\+([0-9a-fA-F]{4})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)))
    .replace(/%%[cC]/g, "⌀")
    .replace(/%%[dD]/g, "°")
    .replace(/%%[pP]/g, "±")
    .replace(/%%[uUoOkK]/g, "")
    .replace(/\\[Pp]/g, "\n")
    .replace(/\\[Ss]([^;]*?)[\^#/]([^;]*?);/g, "$1/$2")
    .replace(/\\[ACFHQTWfacpqhtw][^;\\{}]*;/g, "")
    .replace(/\\[LlOoKkNX~]/g, (m) => (m === "\\~" ? " " : ""))
    .replace(/\\([\\{}])/g, "$1")
    .replace(/[{}]/g, "");
  return t
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter((l) => l !== "")
    .map((l) => l.slice(0, 500));
}

interface Acumulado {
  capa: string;
  puntos: number[]; // coordenadas del dibujo, y hacia arriba
}
interface TextoCrudo {
  capa: string;
  x: number;
  y: number;
  alto: number;
  angulo: number; // grados, contra el reloj (como CAD)
  texto: string;
}
/** 3.25 · Bloque insertado, con la caja de lo que dibujó (coordenadas del dibujo, y hacia arriba). */
interface SimboloCrudo {
  capa: string;
  bloque: string;
  anidado: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
/** Un elemento ya expandido: sus trazos y textos, para poder dejarlo fuera completo si está lejos. */
interface Elemento {
  trazos: Acumulado[];
  textos: TextoCrudo[];
  simbolos: SimboloCrudo[];
}

function segmentos(angulo: number): number {
  return Math.max(4, Math.min(96, Math.ceil((Math.abs(angulo) / (2 * Math.PI)) * 64)));
}

function puntosArco(cx: number, cy: number, r: number, desde: number, hasta: number): number[] {
  let fin = hasta;
  while (fin <= desde) fin += 2 * Math.PI;
  const n = segmentos(fin - desde);
  const out: number[] = [];
  for (let i = 0; i <= n; i++) {
    const a = desde + ((fin - desde) * i) / n;
    out.push(cx + r * Math.cos(a), cy + r * Math.sin(a));
  }
  return out;
}

/** Tramo con bulge entre dos vértices de una polilínea (bulge = tan(ángulo/4)). */
function tramoBulge(x1: number, y1: number, x2: number, y2: number, bulge: number, out: number[]) {
  const cuerda = Math.hypot(x2 - x1, y2 - y1);
  if (!bulge || cuerda === 0) {
    out.push(x2, y2);
    return;
  }
  const theta = 4 * Math.atan(bulge);
  const r = cuerda / (2 * Math.sin(theta / 2));
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const d = Math.sqrt(Math.max(0, r * r - (cuerda / 2) ** 2));
  const sgn = (bulge > 0 ? 1 : -1) * (Math.abs(theta) > Math.PI ? -1 : 1);
  const cx = mx - (sgn * d * (y2 - y1)) / cuerda;
  const cy = my + (sgn * d * (x2 - x1)) / cuerda;
  const a1 = Math.atan2(y1 - cy, x1 - cx);
  const n = segmentos(theta);
  for (let i = 1; i <= n; i++) {
    const a = a1 + (theta * i) / n;
    out.push(cx + Math.abs(r) * Math.cos(a), cy + Math.abs(r) * Math.sin(a));
  }
}

function polilinea(vertices: { x: number; y: number; bulge?: number }[], cerrada: boolean): number[] {
  const vs = vertices.filter((v) => Number.isFinite(v.x) && Number.isFinite(v.y));
  if (vs.length < 2) return [];
  const out = [vs[0]!.x, vs[0]!.y];
  const total = cerrada ? vs.length : vs.length - 1;
  for (let i = 0; i < total; i++) {
    const a = vs[i]!;
    const b = vs[(i + 1) % vs.length]!;
    tramoBulge(a.x, a.y, b.x, b.y, a.bulge ?? 0, out);
  }
  return out;
}

/** Punto de una B-spline por de Boor. Si los nudos no calzan, devuelve null y se usa el polígono de control. */
function puntosSpline(ctrl: IPoint[], nudos: number[], grado: number): number[] | null {
  const n = ctrl.length;
  if (grado < 1 || nudos.length !== n + grado + 1) return null;
  const t0 = nudos[grado]!;
  const t1 = nudos[n]!;
  if (!(t1 > t0)) return null;
  const pasos = Math.min(200, Math.max(8, n * 8));
  const out: number[] = [];
  for (let s = 0; s <= pasos; s++) {
    const t = s === pasos ? t1 - 1e-9 * (t1 - t0) : t0 + ((t1 - t0) * s) / pasos;
    let k = grado;
    while (k < n - 1 && t >= nudos[k + 1]!) k++;
    const d = Array.from({ length: grado + 1 }, (_, j) => ({ x: ctrl[j + k - grado]!.x, y: ctrl[j + k - grado]!.y }));
    for (let r = 1; r <= grado; r++) {
      for (let j = grado; j >= r; j--) {
        const i = j + k - grado;
        const den = nudos[i + grado - r + 1]! - nudos[i]!;
        const alfa = den === 0 ? 0 : (t - nudos[i]!) / den;
        d[j] = { x: (1 - alfa) * d[j - 1]!.x + alfa * d[j]!.x, y: (1 - alfa) * d[j - 1]!.y + alfa * d[j]!.y };
      }
    }
    out.push(d[grado]!.x, d[grado]!.y);
  }
  return out;
}

/** Los DXF guardan las letras fuera de ASCII como \U+00F1 («ñ»). */
const legible = (nombre: string) => nombre.replace(/\\U\+([0-9a-f]{4})/gi, (_, h: string) => String.fromCharCode(Number.parseInt(h, 16)));

/** El eje Z de la entidad apunta hacia abajo: el dibujo está espejado en x (OCS). */
function espejo(e: Record<string, unknown>): boolean {
  const z = (e.extrusionDirection as IPoint | undefined)?.z ?? (e.extrusionDirectionZ as number | undefined);
  return typeof z === "number" && z < 0;
}

type Entidad = IEntity & Record<string, any>;

interface Contexto {
  bloques: IDxf["blocks"];
  omitidas: Map<string, number>;
  sinBloque: Set<string>;
  entidades: number;
  /** Puntos, textos y copias de bloques expandidos hasta ahora, para cortar antes de quedarse sin memoria. */
  puntos: number;
  textos: number;
  inserciones: number;
  /** Se pasó un tope durante la expansión: lo que falta no se expande. */
  cortado: boolean;
  /** Bloques que no se abrieron por estar anidados a más de MAX_PROFUNDIDAD niveles. */
  profundos: number;
}

/** Expande una entidad (y sus bloques) a trazos y textos en coordenadas del dibujo. */
function expandir(e: Entidad, m: Matriz, capaPadre: string | null, prof: number, ctx: Contexto, el: Elemento, pila: string[]) {
  if (e.visible === false || ctx.cortado) return;
  const capa = (capaPadre && (!e.layer || e.layer === "0") ? capaPadre : e.layer) || "0";
  const mm = espejo(e) ? multiplicar(m, escalar(-1, 1)) : m;
  const trazo = (pts: number[], matriz = mm) => {
    if (pts.length < 4) return;
    const out = new Array<number>(pts.length);
    for (let i = 0; i < pts.length; i += 2) {
      const x = pts[i]!;
      const y = pts[i + 1]!;
      out[i] = matriz[0] * x + matriz[2] * y + matriz[4];
      out[i + 1] = matriz[1] * x + matriz[3] * y + matriz[5];
    }
    if (!out.every(Number.isFinite)) return;
    el.trazos.push({ capa, puntos: out });
    ctx.puntos += out.length / 2;
    if (ctx.puntos > MAX_PUNTOS_EXPANDIDOS) ctx.cortado = true;
  };
  const texto = (x: number, y: number, alto: number, rotGrados: number, crudo: string, multilinea: boolean) => {
    const lineas = multilinea ? limpiarTexto(crudo) : limpiarTexto(crudo.replace(/\\P/gi, " "));
    if (!lineas.length || !(alto > 0)) return;
    const rad = (rotGrados * Math.PI) / 180;
    // Escala y giro del bloque sobre el texto.
    const ex = Math.hypot(mm[0], mm[1]);
    const giroBloque = Math.atan2(mm[1], mm[0]);
    lineas.forEach((l, i) => {
      // Cada línea baja 1,4 altos, perpendicular a la dirección del texto.
      const lx = x + Math.sin(rad) * alto * 1.4 * i;
      const ly = y - Math.cos(rad) * alto * 1.4 * i;
      ctx.textos++;
      if (ctx.textos > MAX_TEXTOS_EXPANDIDOS) ctx.cortado = true;
      el.textos.push({
        capa,
        x: mm[0] * lx + mm[2] * ly + mm[4],
        y: mm[1] * lx + mm[3] * ly + mm[5],
        alto: alto * ex,
        angulo: rotGrados + (giroBloque * 180) / Math.PI,
        texto: l,
      });
    });
  };

  ctx.entidades++;
  switch (e.type) {
    case "LINE": {
      const [a, b] = (e.vertices ?? []) as IPoint[];
      if (a && b) trazo([a.x, a.y, b.x, b.y]);
      break;
    }
    case "LWPOLYLINE":
      trazo(polilinea(e.vertices ?? [], Boolean(e.shape)));
      break;
    case "POLYLINE": {
      if (e.isPolyfaceMesh || e.is3dPolygonMesh) {
        // Mallas 3D: se dibujan sus vértices como una línea, que es lo que se ve en planta.
        trazo(polilinea((e.vertices ?? []).filter((v: Entidad) => !v.faces), false));
        break;
      }
      trazo(polilinea(e.vertices ?? [], Boolean(e.shape)));
      break;
    }
    case "CIRCLE":
      if (e.radius > 0) trazo(puntosArco(e.center.x, e.center.y, e.radius, 0, 2 * Math.PI));
      break;
    case "ARC":
      if (e.radius > 0) trazo(puntosArco(e.center.x, e.center.y, e.radius, e.startAngle ?? 0, e.endAngle ?? 2 * Math.PI));
      break;
    case "ELLIPSE": {
      const { center: c, majorAxisEndPoint: may } = e;
      const ratio = e.axisRatio ?? 1;
      if (!c || !may) break;
      const desde = e.startAngle ?? 0;
      let hasta = e.endAngle ?? 2 * Math.PI;
      while (hasta <= desde) hasta += 2 * Math.PI;
      const n = segmentos(hasta - desde);
      const pts: number[] = [];
      for (let i = 0; i <= n; i++) {
        const t = desde + ((hasta - desde) * i) / n;
        pts.push(c.x + may.x * Math.cos(t) - may.y * ratio * Math.sin(t), c.y + may.y * Math.cos(t) + may.x * ratio * Math.sin(t));
      }
      trazo(pts);
      break;
    }
    case "SPLINE": {
      const ctrl: IPoint[] = e.controlPoints ?? [];
      const ajuste: IPoint[] = e.fitPoints ?? [];
      const curva = ctrl.length >= 2 ? puntosSpline(ctrl, e.knotValues ?? [], e.degreeOfSplineCurve ?? 3) : null;
      const pts = curva ?? (ajuste.length >= 2 ? ajuste : ctrl).flatMap((p) => [p.x, p.y]);
      trazo(pts);
      break;
    }
    case "SOLID":
    case "3DFACE": {
      const p: IPoint[] = (e.points ?? e.vertices ?? []).filter(Boolean);
      if (p.length < 3) break;
      // SOLID guarda sus esquinas en zigzag: 1, 2, 4, 3.
      const orden = e.type === "SOLID" && p.length === 4 ? [p[0]!, p[1]!, p[3]!, p[2]!] : p;
      trazo([...orden, orden[0]!].flatMap((q) => [q.x, q.y]));
      break;
    }
    case "TEXT": {
      const alinear = (e.halign || e.valign) && e.endPoint ? e.endPoint : e.startPoint;
      if (alinear && e.text) texto(alinear.x, alinear.y, e.textHeight ?? 0, e.rotation ?? 0, String(e.text), false);
      break;
    }
    case "MTEXT": {
      if (!e.position || !e.text) break;
      // En MTEXT el código 50 va en radianes (en TEXT, en grados); el vector de dirección (11/21) manda si viene.
      const dir = e.directionVector as IPoint | undefined;
      const rot = dir && (dir.x || dir.y) ? (Math.atan2(dir.y, dir.x) * 180) / Math.PI : ((e.rotation ?? 0) * 180) / Math.PI;
      // MTEXT se ancla arriba: se baja una altura para que quede como TEXT, con la base en la línea.
      const rad = (rot * Math.PI) / 180;
      const h = e.height ?? 0;
      texto(e.position.x + Math.sin(rad) * h, e.position.y - Math.cos(rad) * h, h, rot, String(e.text), true);
      break;
    }
    case "INSERT":
    case "DIMENSION": {
      const nombre: string = e.type === "INSERT" ? e.name : e.block;
      const bloque = nombre ? ctx.bloques?.[nombre] : undefined;
      if (!bloque) {
        if (e.type === "INSERT" && nombre) ctx.sinBloque.add(nombre);
        if (e.type === "DIMENSION" && e.text && e.middleOfText) texto(e.middleOfText.x, e.middleOfText.y, 0.25, 0, String(e.text), false);
        break;
      }
      if (pila.includes(nombre)) break;
      if (prof >= MAX_PROFUNDIDAD) {
        ctx.profundos++;
        break;
      }
      const base = bloque.position ?? { x: 0, y: 0 };
      const unaVez = (dx: number, dy: number) => {
        if (ctx.cortado) return;
        if (++ctx.inserciones > MAX_INSERCIONES) {
          ctx.cortado = true;
          return;
        }
        // Las cotas guardan su bloque ya en coordenadas del dibujo.
        const local: Matriz =
          e.type === "DIMENSION"
            ? IDENTIDAD
            : multiplicar(
                mover(e.position?.x ?? 0, e.position?.y ?? 0),
                multiplicar(girar(((e.rotation ?? 0) * Math.PI) / 180), multiplicar(mover(dx, dy), multiplicar(escalar(e.xScale ?? 1, e.yScale ?? 1), mover(-base.x, -base.y)))),
              );
        const nueva = multiplicar(mm, local);
        const desde = el.trazos.length;
        for (const hija of bloque.entities ?? []) expandir(hija as Entidad, nueva, capa, prof + 1, ctx, el, [...pila, nombre]);
        // 3.25: dónde quedó el símbolo, para reconocer luminarias, enchufes, artefactos… al pasarlo al plano.
        if (e.type === "INSERT" && el.trazos.length > desde && el.simbolos.length < MAX_SIMBOLOS) {
          let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
          for (let i = desde; i < el.trazos.length; i++) {
            const ps = el.trazos[i]!.puntos;
            for (let j = 0; j + 1 < ps.length; j += 2) {
              if (ps[j]! < x0) x0 = ps[j]!;
              if (ps[j]! > x1) x1 = ps[j]!;
              if (ps[j + 1]! < y0) y0 = ps[j + 1]!;
              if (ps[j + 1]! > y1) y1 = ps[j + 1]!;
            }
          }
          if ([x0, y0, x1, y1].every(Number.isFinite)) el.simbolos.push({ capa, bloque: nombre, anidado: prof, x0, y0, x1, y1 });
        }
      };
      const filas = Math.max(1, Math.min(100, e.rowCount ?? 1));
      const columnas = Math.max(1, Math.min(100, e.columnCount ?? 1));
      for (let f = 0; f < filas && !ctx.cortado; f++) for (let k = 0; k < columnas && !ctx.cortado; k++) unaVez(k * (e.columnSpacing ?? 0), f * (e.rowSpacing ?? 0));
      break;
    }
    case "POINT":
    case "ATTDEF":
    case "VERTEX":
      ctx.entidades--;
      break;
    default:
      ctx.entidades--;
      ctx.omitidas.set(e.type, (ctx.omitidas.get(e.type) ?? 0) + 1);
  }
}

function caja(el: Elemento): [number, number, number, number] | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const t of el.trazos) {
    for (let i = 0; i < t.puntos.length; i += 2) {
      const x = t.puntos[i]!, y = t.puntos[i + 1]!;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  for (const t of el.textos) {
    if (t.x < x0) x0 = t.x;
    if (t.x > x1) x1 = t.x;
    if (t.y < y0) y0 = t.y;
    if (t.y > y1) y1 = t.y;
  }
  return Number.isFinite(x0) ? [x0, y0, x1, y1] : null;
}

function percentil(orden: number[], p: number): number {
  return orden[Math.min(orden.length - 1, Math.max(0, Math.floor(p * (orden.length - 1))))]!;
}

/** Redondea a un paso que no se nota en pantalla, para que el JSON pese menos. */
function redondeador(extension: number): (v: number) => number {
  const digitos = Math.max(0, Math.min(8, 5 - Math.floor(Math.log10(Math.max(extension, 1e-9)))));
  const f = 10 ** digitos;
  return (v) => Math.round(v * f) / f;
}

/**
 * Entidades que dxf-parser salta sin avisar. Se cuentan en el texto para decirle a la persona qué falta
 * (en bloques cuenta las definiciones, no cada copia).
 */
const NO_LEIDAS = /^[ \t]*0\r?\n[ \t]*(ATTRIB|MLINE|HATCH|LEADER|MLEADER|MULTILEADER|ACAD_TABLE|IMAGE|WIPEOUT|REGION|TRACE)[ \t]*\r?$/gm;

export function contarNoLeidas(texto: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const m of texto.matchAll(NO_LEIDAS)) out.set(m[1]!, (out.get(m[1]!) ?? 0) + 1);
  return out;
}

export function leerDxf(texto: string): DibujoLeido {
  let dxf: IDxf | null;
  try {
    dxf = new DxfParser().parseSync(texto);
  } catch (e) {
    throw new ErrorCad("No se pudo leer el DXF: el archivo está dañado o no es un DXF de texto.", [e instanceof Error ? e.message.slice(0, 200) : ""]);
  }
  if (!dxf || !Array.isArray(dxf.entities)) throw new ErrorCad("El archivo no trae la sección de dibujo (ENTITIES) de un DXF.");

  const header = (dxf.header ?? {}) as Record<string, unknown>;
  const acadver = typeof header.$ACADVER === "string" ? header.$ACADVER : null;
  const unidad = UNIDADES[Number(header.$INSUNITS)];
  const factor = unidad?.metros ?? 1;

  const ctx: Contexto = { bloques: dxf.blocks ?? {}, omitidas: new Map(), sinBloque: new Set(), entidades: 0, puntos: 0, textos: 0, inserciones: 0, cortado: false, profundos: 0 };
  const elementos: Elemento[] = [];
  let papel = 0;
  for (const e of dxf.entities as Entidad[]) {
    if (e.inPaperSpace) {
      papel++;
      continue;
    }
    if (ctx.cortado) break;
    const el: Elemento = { trazos: [], textos: [], simbolos: [] };
    expandir(e, IDENTIDAD, null, 0, ctx, el, []);
    if (el.trazos.length || el.textos.length) elementos.push(el);
  }
  if (!elementos.length) {
    throw new ErrorCad(
      papel
        ? "El DXF solo tiene dibujo en las presentaciones (paper space). Expórtalo desde el espacio modelo."
        : "El archivo no tiene nada que dibujar: ni líneas, ni curvas, ni textos.",
    );
  }

  const avisos: string[] = [];
  // Elementos sueltos lejos del resto: la zona del dibujo va de los centros del 5 % al 95 %, con un margen del doble de ancho a cada lado.
  const cajas = elementos.map(caja);
  let lejanos = 0;
  let dentro = elementos;
  if (elementos.length >= 20) {
    const cx = cajas.map((c) => (c![0] + c![2]) / 2).sort((a, b) => a - b);
    const cy = cajas.map((c) => (c![1] + c![3]) / 2).sort((a, b) => a - b);
    const [ax, bx, ay, by] = [percentil(cx, 0.05), percentil(cx, 0.95), percentil(cy, 0.05), percentil(cy, 0.95)];
    const rx = Math.max(bx - ax, by - ay, 1e-6) * 2;
    const ry = rx;
    // Se deja fuera lo que se sale de esa zona, aunque sea en parte: una línea suelta de kilómetros
    // tiene el centro cerca del dibujo, pero lo achica igual.
    dentro = elementos.filter((_, i) => {
      const c = cajas[i]!;
      const ok = c[0] >= ax - rx && c[2] <= bx + rx && c[1] >= ay - ry && c[3] <= by + ry;
      if (!ok) lejanos++;
      return ok;
    });
  }
  if (lejanos) avisos.push(lejanos === 1 ? "1 elemento muy lejos del resto del dibujo quedó fuera." : `${lejanos} elementos muy lejos del resto del dibujo quedaron fuera.`);

  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const el of dentro) {
    const c = caja(el)!;
    x0 = Math.min(x0, c[0]);
    y0 = Math.min(y0, c[1]);
    x1 = Math.max(x1, c[2]);
    y1 = Math.max(y1, c[3]);
  }
  const ancho = (x1 - x0) * factor;
  const largo = (y1 - y0) * factor;
  const r = redondeador(Math.max(ancho, largo));
  const aX = (x: number) => r((x - x0) * factor);
  const aY = (y: number) => r((y1 - y) * factor);

  // Capas en el orden de la tabla del archivo; las que no están en la tabla, al final.
  const tabla = (dxf.tables?.layer?.layers ?? {}) as Record<string, { visible?: boolean; frozen?: boolean }>;
  const capas = new Map<string, CapaCad>();
  const capaDe = (nombre: string): CapaCad => {
    let c = capas.get(nombre);
    if (!c) {
      const def = tabla[nombre];
      const visible = (def?.visible ?? true) && !def?.frozen && nombre.toLowerCase() !== "defpoints";
      c = { nombre: legible(nombre).slice(0, 255), visible, trazos: [], textos: [] };
      capas.set(nombre, c);
    }
    return c;
  };

  let puntos = 0;
  let textos = 0;
  let simbolos = 0;
  let cortado = false;
  for (const el of dentro) {
    for (const t of el.trazos) {
      if (puntos + t.puntos.length / 2 > MAX_PUNTOS) {
        cortado = true;
        break;
      }
      const out = new Array<number>(t.puntos.length);
      for (let i = 0; i < t.puntos.length; i += 2) {
        out[i] = aX(t.puntos[i]!);
        out[i + 1] = aY(t.puntos[i + 1]!);
      }
      capaDe(t.capa).trazos.push(out);
      puntos += t.puntos.length / 2;
    }
    for (const t of el.textos) {
      if (textos >= MAX_TEXTOS) {
        cortado = true;
        break;
      }
      const tc: TextoCad = { x: aX(t.x), y: aY(t.y), alto: Math.max(r(t.alto * factor), 1e-6), angulo: r(-t.angulo), texto: t.texto };
      capaDe(t.capa).textos.push(tc);
      textos++;
    }
    for (const sb of el.simbolos) {
      if (simbolos >= MAX_SIMBOLOS) break;
      const c = capaDe(sb.capa);
      (c.simbolos ??= []).push({
        bloque: legible(sb.bloque).slice(0, 255) || "bloque",
        x: aX((sb.x0 + sb.x1) / 2),
        y: aY((sb.y0 + sb.y1) / 2),
        ancho: Math.max(0, r((sb.x1 - sb.x0) * factor)),
        largo: Math.max(0, r((sb.y1 - sb.y0) * factor)),
        anidado: sb.anidado,
      });
      simbolos++;
    }
    if (cortado) break;
  }
  if (ctx.inserciones > MAX_INSERCIONES)
    avisos.push(`El plano repite demasiados bloques (matrices dentro de matrices): se dejó de copiarlos después de ${MAX_INSERCIONES.toLocaleString("es-CL")} copias y falta parte del dibujo.`);
  else if (ctx.cortado && !cortado) avisos.push("El plano es muy grande: se dejó de leer antes del final y falta parte del dibujo.");
  if (ctx.profundos) avisos.push(`${ctx.profundos} bloque${ctx.profundos === 1 ? "" : "s"} anidado${ctx.profundos === 1 ? "" : "s"} a más de ${MAX_PROFUNDIDAD} niveles no se dibuj${ctx.profundos === 1 ? "ó" : "aron"}.`);
  if (cortado) avisos.push(`El plano es muy grande: se muestran los primeros ${puntos.toLocaleString("es-CL")} puntos y ${textos.toLocaleString("es-CL")} textos.`);
  if (ctx.sinBloque.size) avisos.push(`Faltan ${ctx.sinBloque.size} bloque${ctx.sinBloque.size === 1 ? "" : "s"} en el archivo (por ejemplo, referencias externas): ${[...ctx.sinBloque].slice(0, 5).join(", ")}.`);
  const noLeidas = contarNoLeidas(texto);
  for (const [t, n] of noLeidas) ctx.omitidas.set(t, (ctx.omitidas.get(t) ?? 0) + n);
  if (ctx.omitidas.size) {
    const lista = [...ctx.omitidas].sort((a, b) => b[1] - a[1]).map(([t, n]) => `${t} (${n})`);
    const explotar = noLeidas.has("ATTRIB") || noLeidas.has("MLINE") ? " Para verlos, explota esos bloques y multilíneas (EXPLODE) en AutoCAD antes de exportar." : "";
    avisos.push(`No se dibujan: ${lista.slice(0, 8).join(", ")}.${explotar}`);
  }
  if (papel) avisos.push(`Se saltaron ${papel} elementos de las presentaciones (paper space): se muestra solo el espacio modelo.`);
  if (!unidad) avisos.push("El archivo no dice sus unidades: las medidas van en unidades del dibujo, sin escala en metros.");

  const orden = Object.keys(tabla).map(legible);
  const lista = [...capas.values()]
    .filter((c) => c.trazos.length || c.textos.length || c.simbolos?.length)
    .sort((a, b) => {
      const ia = orden.indexOf(a.nombre);
      const ib = orden.indexOf(b.nombre);
      return (ia < 0 ? Infinity : ia) - (ib < 0 ? Infinity : ib) || a.nombre.localeCompare(b.nombre, "es");
    });

  return {
    capas: lista,
    unidades: unidad?.nombre ?? "sin unidades",
    en_metros: Boolean(unidad),
    ancho: r(ancho),
    largo: r(largo),
    entidades: ctx.entidades,
    avisos,
    acadver,
  };
}
