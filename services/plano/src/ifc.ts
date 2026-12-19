/**
 * Lectura de modelos IFC con web-ifc (WASM, sin programas instalados).
 *
 * Acepta IFC 2x3, IFC4 e IFC4x3 en texto (.ifc) o comprimidos (.ifczip). Del modelo saca:
 * - pisos (IfcBuildingStorey) con su cota y altura;
 * - recintos (IfcSpace) con su contorno real en planta, tomado de la cara de abajo de su geometría;
 * - muros y pilares (capas arquitectura y estructura);
 * - cañerías, ductos, cables y equipos (capas sanitaria, clima y eléctrica), si el modelo los trae.
 *
 * Coordenadas: web-ifc entrega metros con la altura en y. Aquí se pasan a planta: x = este,
 * y = sur (hacia abajo en pantalla, el norte queda arriba) y z = altura. Un elemento que no se puede
 * leer no detiene la lectura: queda en `avisos`.
 */
import { inflateRawSync } from "node:zlib";
import { esEspecialidad, TIPO_GENERICO, tipoInstalacion, type CapaPlanoId, type FormaInstalacion } from "@trenoma/contracts";
import * as W from "web-ifc";
import { deducirRecintos } from "./recintos-muros.ts";

export interface P2 {
  x: number;
  y: number;
}

export interface PisoModelo {
  id: number;
  nombre: string;
  /** Cota del piso en metros, según la geometría de sus recintos (o el atributo Elevation). */
  cota: number;
  /** Altura de piso a cielo en metros. */
  altura: number;
}

export interface EspacioModelo {
  id: number;
  piso: number;
  /** Name del IFC (suele ser el número o código del recinto). */
  codigo: string | null;
  /** LongName del IFC, o Name si no hay. */
  nombre: string | null;
  /** NetFloorArea o GrossFloorArea del modelo, si las trae. */
  m2Modelo: number | null;
  poligono: P2[];
  zMin: number;
  zMax: number;
}

export interface ElementoModelo {
  capa: CapaPlanoId;
  /** 3.25 · Qué es, en instalaciones: «Luminaria», «WC», «Agua fría»… (ver `tipoDeIfc`). */
  tipo?: string;
  piso: number;
  forma: "poligono" | "linea";
  puntos: P2[];
  zMin: number;
  zMax: number;
}

export interface ModeloIfc {
  /** "IFC2X3", "IFC4", "IFC4X3"… */
  esquema: string;
  pisos: PisoModelo[];
  espacios: EspacioModelo[];
  elementos: ElementoModelo[];
  avisos: string[];
}

export class ErrorModelo extends Error {
  readonly detalles: string[];
  constructor(message: string, detalles: string[] = []) {
    super(message);
    this.name = "ErrorModelo";
    this.detalles = detalles;
  }
}

// ─── Formato del archivo ─────────────────────────────────────────────────────

const texto = (b: Uint8Array, desde = 0, largo = 64) => new TextDecoder("latin1").decode(b.subarray(desde, desde + largo));

/** true si los bytes son un IFC en texto (STEP) o un .ifczip. */
export function esModeloIfc(datos: Uint8Array): boolean {
  const inicio = texto(datos, 0, 256).replace(/^﻿/, "").trimStart();
  if (inicio.startsWith("ISO-10303-21")) return true;
  return esZip(datos) && nombresZip(datos).some((n) => /\.ifc$/i.test(n));
}

const esZip = (d: Uint8Array) => d.length > 22 && d[0] === 0x50 && d[1] === 0x4b && d[2] === 0x03 && d[3] === 0x04;

interface EntradaZip {
  nombre: string;
  metodo: number;
  comprimido: number;
  offset: number;
}

function entradasZip(d: Uint8Array): EntradaZip[] {
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
  let fin = -1;
  for (let i = d.length - 22; i >= Math.max(0, d.length - 66_000); i--) {
    if (v.getUint32(i, true) === 0x06054b50) {
      fin = i;
      break;
    }
  }
  if (fin < 0) throw new ErrorModelo("El .ifczip está dañado: no se encontró su índice.");
  const total = v.getUint16(fin + 10, true);
  let p = v.getUint32(fin + 16, true);
  const entradas: EntradaZip[] = [];
  for (let i = 0; i < total && p + 46 <= d.length && v.getUint32(p, true) === 0x02014b50; i++) {
    const largoNombre = v.getUint16(p + 28, true);
    entradas.push({
      metodo: v.getUint16(p + 10, true),
      comprimido: v.getUint32(p + 20, true),
      offset: v.getUint32(p + 42, true),
      nombre: new TextDecoder().decode(d.subarray(p + 46, p + 46 + largoNombre)),
    });
    p += 46 + largoNombre + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return entradas;
}

function nombresZip(d: Uint8Array): string[] {
  try {
    return entradasZip(d).map((e) => e.nombre);
  } catch {
    return [];
  }
}

/** Saca el primer .ifc de un .ifczip. */
function abrirZip(d: Uint8Array): Uint8Array {
  const e = entradasZip(d).find((x) => /\.ifc$/i.test(x.nombre));
  if (!e) throw new ErrorModelo("El .ifczip no trae ningún archivo .ifc adentro.");
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
  const inicio = e.offset + 30 + v.getUint16(e.offset + 26, true) + v.getUint16(e.offset + 28, true);
  const bloque = d.subarray(inicio, inicio + e.comprimido);
  if (e.metodo === 0) return bloque;
  if (e.metodo === 8) return new Uint8Array(inflateRawSync(bloque));
  throw new ErrorModelo(`El .ifczip usa una compresión que no se puede leer (método ${e.metodo}). Guárdalo como .ifc.`);
}

// ─── Geometría en planta ─────────────────────────────────────────────────────

/** Triángulos en metros: x, y de planta y z de altura, 9 números por triángulo. */
type Triangulos = number[];

const areaPoligono = (p: P2[]) => Math.abs(p.reduce((s, a, i) => s + a.x * p[(i + 1) % p.length]!.y - p[(i + 1) % p.length]!.x * a.y, 0)) / 2;

export function areaDe(p: P2[]): number {
  return areaPoligono(p);
}

function dentro(pt: P2, pol: P2[]): boolean {
  let adentro = false;
  for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) {
    const a = pol[i]!;
    const b = pol[j]!;
    if (a.y > pt.y !== b.y > pt.y && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) adentro = !adentro;
  }
  return adentro;
}

/** Envolvente convexa (cadena monótona). */
export function envolvente(puntos: P2[]): P2[] {
  const p = [...new Map(puntos.map((q) => [`${q.x.toFixed(3)},${q.y.toFixed(3)}`, q])).values()].sort((a, b) => a.x - b.x || a.y - b.y);
  if (p.length < 3) return p;
  const cruz = (o: P2, a: P2, b: P2) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const abajo: P2[] = [];
  for (const q of p) {
    while (abajo.length >= 2 && cruz(abajo[abajo.length - 2]!, abajo[abajo.length - 1]!, q) <= 0) abajo.pop();
    abajo.push(q);
  }
  const arriba: P2[] = [];
  for (const q of [...p].reverse()) {
    while (arriba.length >= 2 && cruz(arriba[arriba.length - 2]!, arriba[arriba.length - 1]!, q) <= 0) arriba.pop();
    arriba.push(q);
  }
  return [...abajo.slice(0, -1), ...arriba.slice(0, -1)];
}

/** Quita puntos repetidos y los que quedan en línea recta entre sus vecinos. */
export function simplificar(pol: P2[]): P2[] {
  let p = pol.filter((q, i) => {
    const s = pol[(i + 1) % pol.length]!;
    return Math.hypot(q.x - s.x, q.y - s.y) > 0.002;
  });
  let cambio = true;
  while (cambio && p.length > 3) {
    cambio = false;
    for (let i = 0; i < p.length; i++) {
      const a = p[(i - 1 + p.length) % p.length]!;
      const b = p[i]!;
      const c = p[(i + 1) % p.length]!;
      const largo = Math.hypot(c.x - a.x, c.y - a.y) || 1;
      if (Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) / largo < 0.003) {
        p = p.filter((_, k) => k !== i);
        cambio = true;
        break;
      }
    }
  }
  return p;
}

/**
 * Contornos en planta de la cara de abajo: triángulos horizontales a la altura mínima,
 * y de ellos los bordes que usa un solo triángulo, encadenados en anillos.
 * Devuelve los anillos exteriores (los que no están dentro de otro), del más grande al más chico.
 */
export function contornos(tri: Triangulos): P2[][] {
  if (tri.length < 9) return [];
  let zMin = Infinity;
  for (let i = 2; i < tri.length; i += 3) zMin = Math.min(zMin, tri[i]!);
  const clave = (x: number, y: number) => `${Math.round(x * 1000)},${Math.round(y * 1000)}`;
  const punto = new Map<string, P2>();
  const usos = new Map<string, number>();
  const aristas: [string, string][] = [];
  for (let i = 0; i < tri.length; i += 9) {
    const z = [tri[i + 2]!, tri[i + 5]!, tri[i + 8]!];
    if (z.some((v) => Math.abs(v - zMin) > 0.02)) continue;
    const ks = [0, 3, 6].map((o) => {
      const k = clave(tri[i + o]!, tri[i + o + 1]!);
      if (!punto.has(k)) punto.set(k, { x: tri[i + o]!, y: tri[i + o + 1]! });
      return k;
    });
    if (new Set(ks).size < 3) continue;
    for (let e = 0; e < 3; e++) {
      const a = ks[e]!;
      const b = ks[(e + 1) % 3]!;
      const k = a < b ? `${a}|${b}` : `${b}|${a}`;
      usos.set(k, (usos.get(k) ?? 0) + 1);
      aristas.push([a, b]);
    }
  }
  const vecinos = new Map<string, string[]>();
  for (const [a, b] of aristas) {
    const k = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (usos.get(k) !== 1) continue;
    vecinos.set(a, [...(vecinos.get(a) ?? []), b]);
    vecinos.set(b, [...(vecinos.get(b) ?? []), a]);
  }
  const anillos: P2[][] = [];
  const visto = new Set<string>();
  for (const inicio of vecinos.keys()) {
    if (visto.has(inicio)) continue;
    const anillo = [inicio];
    visto.add(inicio);
    let previo = "";
    let actual = inicio;
    for (let paso = 0; paso < 100_000; paso++) {
      const siguiente = (vecinos.get(actual) ?? []).find((n) => n !== previo && (!visto.has(n) || (n === inicio && anillo.length > 2)));
      if (!siguiente || siguiente === inicio) break;
      anillo.push(siguiente);
      visto.add(siguiente);
      previo = actual;
      actual = siguiente;
    }
    if (anillo.length >= 3) anillos.push(simplificar(anillo.map((k) => punto.get(k)!)));
  }
  const validos = anillos.filter((a) => a.length >= 3 && areaPoligono(a) > 0.005).sort((a, b) => areaPoligono(b) - areaPoligono(a));
  return validos.filter((a, i) => !validos.slice(0, i).some((g) => dentro(a[0]!, g) && dentro(a[Math.floor(a.length / 2)]!, g)));
}

/** Eje de un elemento alargado (cañería, ducto): los extremos de sus puntos sobre el eje principal. */
export function eje(puntos: P2[]): P2[] | null {
  if (puntos.length < 2) return null;
  const mx = puntos.reduce((s, p) => s + p.x, 0) / puntos.length;
  const my = puntos.reduce((s, p) => s + p.y, 0) / puntos.length;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const p of puntos) {
    sxx += (p.x - mx) ** 2;
    syy += (p.y - my) ** 2;
    sxy += (p.x - mx) * (p.y - my);
  }
  const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const d = { x: Math.cos(ang), y: Math.sin(ang) };
  const ts = puntos.map((p) => (p.x - mx) * d.x + (p.y - my) * d.y);
  const t0 = Math.min(...ts);
  const t1 = Math.max(...ts);
  const ancho = Math.max(...puntos.map((p) => Math.abs(-(p.x - mx) * d.y + (p.y - my) * d.x))) * 2;
  if (t1 - t0 < 0.3 || t1 - t0 < ancho * 2) return null;
  return [
    { x: mx + d.x * t0, y: my + d.y * t0 },
    { x: mx + d.x * t1, y: my + d.y * t1 },
  ];
}

// ─── Lectura del modelo ──────────────────────────────────────────────────────

let api: Promise<W.IfcAPI> | null = null;
function motor(): Promise<W.IfcAPI> {
  api ??= (async () => {
    const a = new W.IfcAPI();
    await a.Init(undefined, true);
    // Los avisos de geometría de web-ifc salen por consola; los que importan quedan en `avisos`.
    a.SetLogLevel(W.LogLevel.LOG_LEVEL_OFF);
    return a;
  })();
  return api;
}

const tipos = (...nombres: string[]) => nombres.map((n) => (W as unknown as Record<string, number>)[n]).filter((t): t is number => typeof t === "number");

const MUROS = tipos("IFCWALL", "IFCWALLSTANDARDCASE", "IFCWALLELEMENTEDCASE", "IFCCURTAINWALL");
const PILARES = tipos("IFCCOLUMN", "IFCCOLUMNSTANDARDCASE");
const POR_CAPA: [CapaPlanoId, number[]][] = [
  ["gas", tipos("IFCBURNER")],
  ["sanitaria", tipos("IFCPIPESEGMENT", "IFCPIPEFITTING", "IFCSANITARYTERMINAL", "IFCWASTETERMINAL", "IFCFIRESUPPRESSIONTERMINAL", "IFCTANK", "IFCPUMP", "IFCVALVE", "IFCFLOWMETER", "IFCINTERCEPTOR", "IFCSTACKTERMINAL")],
  ["clima", tipos("IFCDUCTSEGMENT", "IFCDUCTFITTING", "IFCAIRTERMINAL", "IFCSPACEHEATER", "IFCUNITARYEQUIPMENT", "IFCFAN", "IFCBOILER", "IFCCHILLER", "IFCDAMPER", "IFCCOIL", "IFCAIRTOAIRHEATRECOVERY", "IFCCOOLINGTOWER", "IFCCONDENSER", "IFCEVAPORATIVECOOLER", "IFCHUMIDIFIER", "IFCCOMPRESSOR", "IFCDUCTSILENCER")],
  ["electrica", tipos("IFCCABLESEGMENT", "IFCCABLECARRIERSEGMENT", "IFCCABLEFITTING", "IFCCABLECARRIERFITTING", "IFCLIGHTFIXTURE", "IFCLAMP", "IFCOUTLET", "IFCSWITCHINGDEVICE", "IFCELECTRICDISTRIBUTIONBOARD", "IFCELECTRICAPPLIANCE", "IFCPROTECTIVEDEVICE", "IFCELECTRICDISTRIBUTIONPOINT", "IFCJUNCTIONBOX", "IFCTRANSFORMER", "IFCELECTRICGENERATOR", "IFCELECTRICMOTOR", "IFCSOLARDEVICE", "IFCAUDIOVISUALAPPLIANCE", "IFCCOMMUNICATIONSAPPLIANCE", "IFCALARM")],
];

/**
 * 3.25 · Tipo fijo por clase IFC, cuando la clase ya lo dice todo. Las demás (cañerías, ductos, artefactos
 * sanitarios, clases genéricas de IFC 2x3) se miran por su sistema, su PredefinedType y su nombre.
 */
const TIPO_CLASE: Record<string, string> = {
  IFCLIGHTFIXTURE: "Luminaria",
  IFCLAMP: "Luminaria",
  IFCOUTLET: "Enchufe",
  IFCSWITCHINGDEVICE: "Interruptor",
  IFCELECTRICDISTRIBUTIONBOARD: "Tablero eléctrico",
  IFCELECTRICDISTRIBUTIONPOINT: "Tablero eléctrico",
  IFCPROTECTIVEDEVICE: "Tablero eléctrico",
  IFCJUNCTIONBOX: "Caja de derivación",
  IFCCABLECARRIERSEGMENT: "Canalización",
  IFCCABLECARRIERFITTING: "Canalización",
  IFCAUDIOVISUALAPPLIANCE: "Punto de corrientes débiles",
  IFCCOMMUNICATIONSAPPLIANCE: "Punto de corrientes débiles",
  IFCALARM: "Punto de corrientes débiles",
  IFCWASTETERMINAL: "Pileta o sumidero",
  IFCFIRESUPPRESSIONTERMINAL: "Red contra incendio",
  IFCVALVE: "Llave de paso",
  IFCFLOWMETER: "Medidor de agua",
  IFCAIRTERMINAL: "Rejilla o difusor",
  IFCSPACEHEATER: "Calefactor",
  IFCBOILER: "Calefactor",
  IFCUNITARYEQUIPMENT: "Equipo de aire acondicionado",
  IFCCHILLER: "Equipo de aire acondicionado",
  IFCCONDENSER: "Equipo de aire acondicionado",
  IFCFAN: "Ventilador",
  IFCBURNER: "Artefacto a gas",
};
/** 3.25 · Clases que en un sistema de gas tienen otro nombre. */
const TIPO_GAS: Record<string, string> = {
  IFCVALVE: "Llave de gas",
  IFCFLOWMETER: "Medidor de gas",
  IFCBURNER: "Artefacto a gas",
  IFCTANK: "Cilindro o estanque de gas",
};
/** PredefinedType de artefactos sanitarios (IfcSanitaryTerminal). */
const ARTEFACTO: Record<string, string> = {
  TOILETPAN: "WC",
  CISTERN: "WC",
  WCSEAT: "WC",
  WASHHANDBASIN: "Lavamanos",
  SINK: "Lavaplatos",
  SHOWER: "Ducha",
  BATH: "Tina",
  BIDET: "Bidé",
  URINAL: "Urinario",
};
/** PredefinedType de sistemas IFC4 (IfcDistributionSystem) en palabras que entiende `tipoInstalacion`. */
const SISTEMA: Record<string, string> = {
  DOMESTICCOLDWATER: "agua fria",
  DOMESTICHOTWATER: "agua caliente",
  SEWAGE: "alcantarillado",
  WASTEWATER: "alcantarillado",
  DRAINAGE: "alcantarillado",
  RAINWATER: "aguas lluvia",
  STORMWATER: "aguas lluvia",
  GAS: "gas",
  FUEL: "gas",
  FIREPROTECTION: "incendio",
  EXHAUST: "extraccion",
  KITCHENEXHAUST: "extraccion",
  VENTILATION: "ducto",
  AIRCONDITIONING: "aire acondicionado",
  HEATING: "calefaccion",
  LIGHTING: "alumbrado",
  DATA: "datos",
  COMMUNICATION: "datos",
  TELEPHONE: "datos",
  TV: "datos",
  SECURITY: "alarma",
};
/** IFC 2x3 usa clases genéricas: se clasifican por el nombre del elemento o de su tipo. */
const GENERICOS = tipos("IFCFLOWSEGMENT", "IFCFLOWFITTING", "IFCFLOWTERMINAL", "IFCFLOWCONTROLLER", "IFCDISTRIBUTIONFLOWELEMENT");
const SEGMENTOS = new Set(tipos("IFCPIPESEGMENT", "IFCDUCTSEGMENT", "IFCCABLESEGMENT", "IFCCABLECARRIERSEGMENT", "IFCFLOWSEGMENT"));
const PALABRAS: [CapaPlanoId, RegExp][] = [
  ["gas", /(^|[^a-z])(gas|glp|lpg)([^a-z]|$)|erdgas|propan/i],
  ["electrica", /cable|kabel|elec|elek|luz|light|lamp|leucht|enchuf|outlet|steck|tablero|switch|protective|junction|lumin/i],
  ["clima", /duct|ducto|luft|air|aire|hvac|clima|vent|calef|heiz|heat|fan|coil|boiler|chiller|unitary|damper/i],
  ["sanitaria", /pipe|rohr|agua|water|wasser|sanit|desag|tuber|wc|lavam|abwasser|drain|valve|tank|pump|toilet|faucet|sink/i],
];

const valor = (x: unknown): unknown => (x && typeof x === "object" && "value" in x ? (x as { value: unknown }).value : x);
const cadena = (x: unknown): string | null => {
  const v = valor(x);
  return typeof v === "string" && v.trim() ? decodificarIfc(v.trim()) : null;
};
const ids = (x: unknown): number[] => (Array.isArray(x) ? x : x ? [x] : []).map((r) => Number(valor(r))).filter((n) => Number.isFinite(n));

/** Textos IFC con escapes \X2\00FC\X0\ (ü) o \S\| ya vienen decodificados por web-ifc en casi todo; esto cubre el resto. */
function decodificarIfc(s: string): string {
  return s
    .replace(/\\X2\\((?:[0-9A-F]{4})+)\\X0\\/gi, (_, h: string) => String.fromCharCode(...h.match(/.{4}/g)!.map((c) => parseInt(c, 16))))
    .replace(/\\X\\([0-9A-F]{2})/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\S\\(.)/g, (_, c: string) => String.fromCharCode(c.charCodeAt(0) + 128));
}

/** Lista de ids de un tipo (vector de web-ifc a arreglo). */
function delTipo(a: W.IfcAPI, modelo: number, tipo: number): number[] {
  const v = a.GetLineIDsWithType(modelo, tipo, true);
  const r: number[] = [];
  for (let i = 0; i < v.size(); i++) r.push(v.get(i));
  return r;
}

/** Factor de las unidades de largo del archivo a metros (para atributos como Elevation). */
function factorLargo(a: W.IfcAPI, modelo: number): number {
  for (const id of delTipo(a, modelo, W.IFCSIUNIT)) {
    const u = a.GetLine(modelo, id);
    if (valor(u.UnitType) !== "LENGTHUNIT") continue;
    const prefijo = valor(u.Prefix);
    return prefijo === "MILLI" ? 0.001 : prefijo === "CENTI" ? 0.01 : prefijo === "DECI" ? 0.1 : prefijo === "KILO" ? 1000 : 1;
  }
  for (const id of delTipo(a, modelo, W.IFCCONVERSIONBASEDUNIT)) {
    const u = a.GetLine(modelo, id);
    if (valor(u.UnitType) !== "LENGTHUNIT") continue;
    const nombre = String(valor(u.Name) ?? "").toUpperCase();
    if (nombre.includes("FOOT")) return 0.3048;
    if (nombre.includes("INCH")) return 0.0254;
  }
  return 1;
}

/** Factor de las unidades de área del archivo a m² (cantidades como NetFloorArea). null si no lo dice. */
function factorArea(a: W.IfcAPI, modelo: number): number | null {
  for (const id of delTipo(a, modelo, W.IFCSIUNIT)) {
    const u = a.GetLine(modelo, id);
    if (valor(u.UnitType) !== "AREAUNIT") continue;
    const prefijo = valor(u.Prefix);
    return prefijo === "MILLI" ? 1e-6 : prefijo === "CENTI" ? 1e-4 : prefijo === "DECI" ? 1e-2 : 1;
  }
  for (const id of delTipo(a, modelo, W.IFCCONVERSIONBASEDUNIT)) {
    const u = a.GetLine(modelo, id);
    if (valor(u.UnitType) === "AREAUNIT" && String(valor(u.Name) ?? "").toUpperCase().includes("FOOT")) return 0.092903;
  }
  return null;
}

/**
 * 3.25 · Sistema al que pertenece cada elemento (IfcRelAssignsToGroup → IfcSystem o IfcDistributionSystem):
 * su nombre («Agua fría», «Domestic Cold Water 1») y su PredefinedType en palabras («agua fria»).
 */
function sistemasDeElementos(a: W.IfcAPI, modelo: number): Map<number, string> {
  const r = new Map<number, string>();
  for (const id of delTipo(a, modelo, W.IFCRELASSIGNSTOGROUP)) {
    try {
      const rel = a.GetLine(modelo, id);
      const g = Number(valor(rel.RelatingGroup));
      if (!/SYSTEM|CIRCUIT/i.test(a.GetNameFromTypeCode(a.GetLineType(modelo, g)))) continue;
      const grupo = a.GetLine(modelo, g) as Record<string, unknown>;
      const predef = String(valor(grupo.PredefinedType) ?? "").toUpperCase();
      const texto = [SISTEMA[predef], cadena(grupo.Name), cadena(grupo.LongName), cadena(grupo.ObjectType)].filter(Boolean).join(" ");
      if (!texto) continue;
      for (const obj of ids(rel.RelatedObjects)) r.set(obj, r.has(obj) ? `${r.get(obj)} ${texto}` : texto);
    } catch {
      // Un grupo roto no impide leer el resto.
    }
  }
  return r;
}

/** Nombre de la clase del tipo de cada elemento (IfcRelDefinesByType), p. ej. "IFCLIGHTFIXTURETYPE". */
function tiposDeElementos(a: W.IfcAPI, modelo: number): Map<number, string> {
  const r = new Map<number, string>();
  for (const id of delTipo(a, modelo, W.IFCRELDEFINESBYTYPE)) {
    try {
      const rel = a.GetLine(modelo, id);
      const tipo = Number(valor(rel.RelatingType));
      const nombre = `${a.GetNameFromTypeCode(a.GetLineType(modelo, tipo))} ${cadena(a.GetLine(modelo, tipo).Name) ?? ""}`;
      for (const obj of ids(rel.RelatedObjects)) r.set(obj, nombre);
    } catch {
      // Un tipo roto no impide leer el resto.
    }
  }
  return r;
}

/** Triángulos de un elemento en metros y en planta. */
function triangulosDe(a: W.IfcAPI, modelo: number, id: number): Triangulos {
  const malla = a.GetFlatMesh(modelo, id);
  const tri: Triangulos = [];
  try {
    for (let g = 0; g < malla.geometries.size(); g++) {
      const pg = malla.geometries.get(g);
      if (pg.geomType !== undefined && pg.geomType !== 0) continue;
      const geo = a.GetGeometry(modelo, pg.geometryExpressID);
      try {
        const v = a.GetVertexArray(geo.GetVertexData(), geo.GetVertexDataSize());
        const ix = a.GetIndexArray(geo.GetIndexData(), geo.GetIndexDataSize());
        const t = pg.flatTransformation;
        for (let k = 0; k < ix.length; k++) {
          const o = ix[k]! * 6;
          const x = v[o]!;
          const y = v[o + 1]!;
          const z = v[o + 2]!;
          // web-ifc: y hacia arriba y z hacia el sur. Planta: x, y (sur) y altura.
          tri.push(t[0]! * x + t[4]! * y + t[8]! * z + t[12]!, t[2]! * x + t[6]! * y + t[10]! * z + t[14]!, t[1]! * x + t[5]! * y + t[9]! * z + t[13]!);
        }
      } finally {
        (geo as { delete?: () => void }).delete?.();
      }
    }
  } finally {
    (malla as { delete?: () => void }).delete?.();
  }
  return tri;
}

const alturas = (tri: Triangulos) => {
  let zMin = Infinity;
  let zMax = -Infinity;
  for (let i = 2; i < tri.length; i += 3) {
    zMin = Math.min(zMin, tri[i]!);
    zMax = Math.max(zMax, tri[i]!);
  }
  return { zMin, zMax };
};
const puntosDe = (tri: Triangulos): P2[] => {
  const p: P2[] = [];
  for (let i = 0; i < tri.length; i += 3) p.push({ x: tri[i]!, y: tri[i + 1]! });
  return p;
};

/** Propiedades y cantidades por elemento (Pset_*, Qto_*), solo las que se usan. */
function propiedades(a: W.IfcAPI, modelo: number) {
  const props = new Map<number, Map<string, unknown>>();
  for (const id of delTipo(a, modelo, W.IFCRELDEFINESBYPROPERTIES)) {
    let rel;
    try {
      rel = a.GetLine(modelo, id);
    } catch {
      continue;
    }
    const defId = Number(valor(rel.RelatingPropertyDefinition));
    if (!Number.isFinite(defId)) continue;
    let def;
    try {
      def = a.GetLine(modelo, defId);
    } catch {
      continue;
    }
    const pares: [string, unknown][] = [];
    for (const pid of ids(def.HasProperties)) {
      const p = a.GetLine(modelo, pid);
      const n = cadena(p.Name);
      if (n) pares.push([n, valor(p.NominalValue)]);
    }
    for (const qid of ids(def.Quantities)) {
      const q = a.GetLine(modelo, qid);
      const n = cadena(q.Name);
      const v = valor(q.AreaValue) ?? valor(q.LengthValue) ?? valor(q.VolumeValue);
      if (n && typeof v === "number") pares.push([n, v]);
    }
    if (!pares.length) continue;
    for (const obj of ids(rel.RelatedObjects)) {
      const m = props.get(obj) ?? new Map<string, unknown>();
      for (const [k, v] of pares) if (!m.has(k)) m.set(k, v);
      props.set(obj, m);
    }
  }
  return props;
}

export interface OpcionesLectura {
  /** Para pruebas: corta la lectura de elementos (no de recintos) después de tantos. */
  maxElementos?: number;
}

export async function leerIfc(entrada: Uint8Array, opciones: OpcionesLectura = {}): Promise<ModeloIfc> {
  const datos = esZip(entrada) ? abrirZip(entrada) : entrada;
  if (!texto(datos, 0, 256).replace(/^﻿/, "").trimStart().startsWith("ISO-10303-21")) {
    throw new ErrorModelo("El archivo no es un modelo IFC. Exporta el modelo como IFC (2x3, 4 o 4.3) desde Revit, ArchiCAD u otro programa BIM.");
  }
  const a = await motor();
  let modelo: number;
  try {
    modelo = a.OpenModel(datos, { COORDINATE_TO_ORIGIN: false, CIRCLE_SEGMENTS: 12 });
  } catch (e) {
    throw new ErrorModelo("No se pudo abrir el modelo IFC: el archivo está dañado o incompleto.", [String(e)]);
  }
  if (modelo < 0) throw new ErrorModelo("No se pudo abrir el modelo IFC: el archivo está dañado o incompleto.");

  try {
    const esquema = a.GetModelSchema(modelo) ?? "IFC";
    const avisos: string[] = [];
    const escala = factorLargo(a, modelo);
    const props = propiedades(a, modelo);
    const area = factorArea(a, modelo) ?? escala * escala;
    const tipoDe = tiposDeElementos(a, modelo);

    // Quién contiene a quién: elemento → piso (contención espacial) y recinto → piso (agregación).
    const padre = new Map<number, number>();
    for (const id of delTipo(a, modelo, W.IFCRELCONTAINEDINSPATIALSTRUCTURE)) {
      const r = a.GetLine(modelo, id);
      const p = Number(valor(r.RelatingStructure));
      for (const h of ids(r.RelatedElements)) if (!padre.has(h)) padre.set(h, p);
    }
    for (const id of delTipo(a, modelo, W.IFCRELAGGREGATES)) {
      const r = a.GetLine(modelo, id);
      const p = Number(valor(r.RelatingObject));
      for (const h of ids(r.RelatedObjects)) if (!padre.has(h)) padre.set(h, p);
    }
    const idsPisos = new Set(delTipo(a, modelo, W.IFCBUILDINGSTOREY));
    const pisoDe = (id: number): number | null => {
      let x: number | undefined = id;
      for (let i = 0; i < 20 && x !== undefined; i++) {
        if (idsPisos.has(x)) return x;
        x = padre.get(x);
      }
      return null;
    };

    // Recintos.
    const espacios: EspacioModelo[] = [];
    let sinGeometria = 0;
    for (const id of delTipo(a, modelo, W.IFCSPACE)) {
      try {
        const l = a.GetLine(modelo, id);
        const tri = triangulosDe(a, modelo, id);
        const [poligono] = contornos(tri);
        const pol = poligono && areaPoligono(poligono) > 0.2 ? poligono : null;
        if (!pol) {
          sinGeometria++;
          continue;
        }
        const { zMin, zMax } = alturas(tri);
        const q = props.get(id);
        const cantidad = [q?.get("NetFloorArea"), q?.get("GrossFloorArea"), q?.get("NetArea"), q?.get("GrossArea")].find((v): v is number => typeof v === "number" && v > 0);
        // Si la cantidad del modelo no se parece a la planta (unidades mal puestas), manda la planta.
        const m2Cantidad = cantidad !== undefined ? cantidad * area : null;
        const m2Planta = areaPoligono(pol);
        const m2Modelo = m2Cantidad !== null && m2Cantidad > m2Planta * 0.2 && m2Cantidad < m2Planta * 5 ? m2Cantidad : null;
        espacios.push({
          id,
          piso: pisoDe(id) ?? -1,
          codigo: cadena(l.Name),
          nombre: cadena(l.LongName) ?? cadena(l.Name),
          m2Modelo,
          poligono: pol,
          zMin,
          zMax,
        });
      } catch (e) {
        sinGeometria++;
        avisos.push(`No se pudo leer el recinto #${id}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    if (sinGeometria) avisos.push(`${sinGeometria} recinto(s) del modelo no tienen geometría en planta; no se dibujaron.`);
    if (!espacios.length) {
      // Sin IfcSpace: los recintos se deducen de muros, pilares y puertas de cada piso.
      const porPiso = new Map<number, { muros: P2[][]; puertas: P2[][]; bases: number[]; techos: number[] }>();
      const sumar = (id: number, puerta: boolean) => {
        try {
          const piso = pisoDe(id);
          if (piso === null) return;
          const tri = triangulosDe(a, modelo, id);
          if (tri.length < 9) return;
          const g = porPiso.get(piso) ?? { muros: [], puertas: [], bases: [], techos: [] };
          porPiso.set(piso, g);
          if (puerta) g.puertas.push(envolvente(puntosDe(tri)));
          else {
            const { zMin, zMax } = alturas(tri);
            g.muros.push(...contornos(tri));
            g.bases.push(zMin);
            g.techos.push(zMax);
          }
        } catch {
          // Se sigue con los demás.
        }
      };
      const vistos = new Set<number>();
      for (const t of [...MUROS, ...PILARES]) for (const id of delTipo(a, modelo, t)) if (!vistos.has(id) && vistos.add(id)) sumar(id, false);
      for (const id of delTipo(a, modelo, W.IFCDOOR)) sumar(id, true);
      const mediana = (v: number[]) => [...v].sort((x, y) => x - y)[Math.floor(v.length / 2)]!;
      let n = 0;
      for (const [piso, g] of porPiso) {
        if (!g.bases.length) continue;
        const cota = mediana(g.bases);
        const techo = mediana(g.techos);
        for (const r of deducirRecintos(g.muros, g.puertas)) {
          espacios.push({ id: -(++n), piso, codigo: null, nombre: null, m2Modelo: r.m2, poligono: r.poligono, zMin: cota, zMax: Math.max(techo, cota + 2) });
        }
      }
      if (n) avisos.push(`El modelo no trae recintos (IfcSpace): deduje ${n} desde los muros y las puertas. Revisa sus nombres y códigos, o exporta el modelo con habitaciones.`);
    }
    if (!espacios.length) {
      throw new ErrorModelo("El modelo no trae recintos (IfcSpace) ni muros con los que deducirlos, así que no hay dónde ubicar los hallazgos.", [
        "Revit: al exportar a IFC, marca «Exportar habitaciones y espacios» (Rooms) y usa la vista 3D con las habitaciones visibles.",
        "ArchiCAD: incluye las Zonas en la traducción IFC.",
        "Si no tienes el modelo de arquitectura, sube la planilla de recintos (xlsx o csv).",
      ]);
    }

    // Pisos: cota por la geometría de sus recintos; si un recinto no tiene piso, el más cercano por altura.
    const pisos: PisoModelo[] = [];
    for (const id of idsPisos) {
      const l = a.GetLine(modelo, id);
      const propios = espacios.filter((e) => e.piso === id);
      const elev = Number(valor(l.Elevation));
      const cotaGeo = propios.length ? [...propios.map((e) => e.zMin)].sort((x, y) => x - y)[Math.floor(propios.length / 2)]! : null;
      const cota = cotaGeo ?? (Number.isFinite(elev) ? elev * escala : null);
      if (cota === null) continue;
      pisos.push({ id, nombre: cadena(l.LongName) ?? cadena(l.Name) ?? "Piso", cota, altura: 0 });
    }
    if (!pisos.length) {
      // Modelo sin pisos: se agrupan los recintos por altura.
      const cotas = [...new Set(espacios.map((e) => Math.round(e.zMin * 2) / 2))].sort((x, y) => x - y);
      cotas.forEach((c, i) => pisos.push({ id: -100 - i, nombre: `Piso ${i + 1}`, cota: c, altura: 0 }));
      avisos.push("El modelo no trae pisos (IfcBuildingStorey); los armé por la altura de los recintos.");
    }
    pisos.sort((x, y) => x.cota - y.cota);
    const pisoPorAltura = (z: number) => [...pisos].reverse().find((p) => p.cota <= z + 0.3)?.id ?? pisos[0]!.id;
    let reubicados = 0;
    for (const e of espacios) {
      if (!pisos.some((p) => p.id === e.piso)) {
        e.piso = pisoPorAltura(e.zMin);
        reubicados++;
      }
    }
    if (reubicados) avisos.push(`${reubicados} recinto(s) no decían en qué piso están; los ubiqué por su altura.`);
    for (const [i, p] of pisos.entries()) {
      const propios = espacios.filter((e) => e.piso === p.id);
      const alto = propios.length ? Math.max(...propios.map((e) => e.zMax - p.cota)) : 0;
      const hastaSiguiente = pisos[i + 1] ? pisos[i + 1]!.cota - p.cota : 0;
      p.altura = Math.min(8, Math.max(2, alto > 0.5 ? alto : hastaSiguiente > 0.5 ? hastaSiguiente : 2.5));
    }

    // Caja del edificio, para saber qué muros son de fachada si el modelo no lo dice.
    const todos = espacios.flatMap((e) => e.poligono);
    const caja = {
      x0: Math.min(...todos.map((p) => p.x)),
      x1: Math.max(...todos.map((p) => p.x)),
      y0: Math.min(...todos.map((p) => p.y)),
      y1: Math.max(...todos.map((p) => p.y)),
    };
    const enFachada = (pol: P2[]) => {
      const m = 0.6;
      const xs = pol.map((p) => p.x);
      const ys = pol.map((p) => p.y);
      return Math.min(...xs) < caja.x0 + m || Math.max(...xs) > caja.x1 - m || Math.min(...ys) < caja.y0 + m || Math.max(...ys) > caja.y1 - m;
    };

    // Muros, pilares e instalaciones.
    const elementos: ElementoModelo[] = [];
    const tope = opciones.maxElementos ?? 50_000;
    let fallidos = 0;
    let genericosSinCapa = 0;
    const procesados = new Set<number>();
    // 3.25 · Tipo de cada instalación: por su clase, su sistema (agua fría, extracción…), su PredefinedType o su nombre.
    const sistemas = sistemasDeElementos(a, modelo);
    const tipoDeIfc = (id: number, l: Record<string, unknown>, capa: CapaPlanoId, forma: FormaInstalacion): string | undefined => {
      if (!esEspecialidad(capa)) return undefined;
      const clase = a.GetNameFromTypeCode(a.GetLineType(modelo, id)).toUpperCase();
      const predef = String(valor(l.PredefinedType) ?? "").toUpperCase();
      const nombres = [sistemas.get(id), cadena(l.Name), cadena(l.ObjectType), tipoDe.get(id)?.replace(/^IFC\w+TYPE\s*/i, ""), cadena(l.Description)];
      if (capa === "gas") {
        if (forma === "equipo" && TIPO_GAS[clase]) return TIPO_GAS[clase];
        // Un trozo de cañería o una unión es red, aunque haya quedado como polígono.
        const f: FormaInstalacion = /SEGMENT|FITTING/.test(clase) ? "linea" : forma;
        return tipoInstalacion(nombres, f, "gas")?.tipo ?? TIPO_GENERICO.gas[f];
      }
      if (forma === "equipo") {
        if (TIPO_CLASE[clase]) return TIPO_CLASE[clase];
        if (clase === "IFCSANITARYTERMINAL") return ARTEFACTO[predef] ?? tipoInstalacion(nombres, "equipo", "sanitaria")?.tipo ?? "Artefacto sanitario";
        // Un trozo de cañería o ducto que no quedó como línea sigue siendo red.
        const red = /SEGMENT|FITTING|DAMPER/.test(clase) ? tipoInstalacion(nombres, "linea", capa)?.tipo : undefined;
        return red ?? tipoInstalacion(nombres, "equipo", capa)?.tipo ?? TIPO_GENERICO[capa].equipo;
      }
      if (TIPO_CLASE[clase]) return TIPO_CLASE[clase];
      return tipoInstalacion(nombres, "linea", capa)?.tipo ?? TIPO_GENERICO[capa].linea;
    };
    // Solo se dibuja en pisos con recintos; lo de un piso sin recintos (p. ej. un modelo de
    // especialidad con pisos propios) va al piso con recintos que le corresponde por altura.
    const utiles = pisos.filter((p) => espacios.some((e) => e.piso === p.id));
    const pisoUtil = (z: number) => [...utiles].reverse().find((p) => p.cota <= z + 0.3)?.id ?? utiles[0]!.id;
    const agregar = (id: number, capaDe: (pol: P2[], l: Record<string, unknown>) => CapaPlanoId | null, segmento: boolean) => {
      // Las listas por tipo incluyen subtipos (IfcWall trae IfcWallStandardCase): cada elemento, una vez.
      if (elementos.length >= tope || procesados.has(id)) return;
      procesados.add(id);
      try {
        const l = a.GetLine(modelo, id) as Record<string, unknown>;
        const tri = triangulosDe(a, modelo, id);
        if (tri.length < 9) return;
        const { zMin, zMax } = alturas(tri);
        const propio = pisoDe(id);
        const piso = propio !== null && utiles.some((p) => p.id === propio) ? propio : pisoUtil(zMin);
        const lineal = segmento ? eje(puntosDe(tri)) : null;
        if (lineal) {
          const capa = capaDe(lineal, l);
          if (capa) elementos.push({ capa, piso, forma: "linea", puntos: lineal, zMin, zMax, tipo: tipoDeIfc(id, l, capa, "linea") });
          return;
        }
        const polis = segmento ? [envolvente(puntosDe(tri))] : contornos(tri);
        const lista = polis.length ? polis : [envolvente(puntosDe(tri))];
        for (const pol of lista) {
          if (pol.length < 3 || areaPoligono(pol) < 0.003) continue;
          const capa = capaDe(pol, l);
          if (capa) elementos.push({ capa, piso, forma: "poligono", puntos: pol, zMin, zMax, tipo: tipoDeIfc(id, l, capa, "equipo") });
        }
      } catch {
        fallidos++;
      }
    };
    for (const t of MUROS)
      for (const id of delTipo(a, modelo, t))
        agregar(
          id,
          (pol) => {
            const externo = props.get(id)?.get("IsExternal");
            return (typeof externo === "boolean" ? externo : enFachada(pol)) ? "estructura" : "arquitectura";
          },
          false,
        );
    for (const t of PILARES) for (const id of delTipo(a, modelo, t)) agregar(id, () => "estructura", false);
    // 3.25 · Una cañería, válvula o medidor de un sistema de gas (o con «gas» en el nombre) va a la capa gas.
    const deGas = (id: number, l: Record<string, unknown>) =>
      /(^|[^a-z])(gas|glp|lpg|fuel)([^a-z]|$)|gas natural|erdgas|propan/i.test([sistemas.get(id), cadena(l.Name), cadena(l.ObjectType), tipoDe.get(id)].filter(Boolean).join(" "));
    for (const [capa, ts] of POR_CAPA)
      for (const t of ts) for (const id of delTipo(a, modelo, t)) agregar(id, (_pol, l) => (capa === "sanitaria" && deGas(id, l) ? "gas" : capa), SEGMENTOS.has(t));
    for (const t of GENERICOS)
      for (const id of delTipo(a, modelo, t))
        agregar(
          id,
          (_pol, l) => {
            const clase = a.GetNameFromTypeCode(a.GetLineType(modelo, id));
            const nombre = [sistemas.get(id), clase, tipoDe.get(id), cadena(l.Name), cadena(l.ObjectType), cadena(l.Description)].filter(Boolean).join(" ");
            const capa = PALABRAS.find(([, re]) => re.test(nombre))?.[0] ?? null;
            if (!capa) genericosSinCapa++;
            return capa;
          },
          SEGMENTOS.has(t),
        );
    if (elementos.length >= tope) avisos.push(`El modelo tiene más de ${tope} elementos; dibujé los primeros ${tope}.`);
    if (fallidos) avisos.push(`${fallidos} elemento(s) del modelo no se pudieron leer y no se dibujaron.`);
    if (genericosSinCapa) avisos.push(`${genericosSinCapa} instalación(es) genérica(s) sin especialidad reconocible por su nombre o tipo; no se dibujaron.`);

    return { esquema, pisos: pisos.filter((p) => espacios.some((e) => e.piso === p.id)), espacios, elementos, avisos };
  } finally {
    a.CloseModel(modelo);
  }
}
