import { z } from "zod";
import { FechaHora, Id, PersonaRef } from "./comun.ts";

/**
 * Planos CAD que la obra sube tal como salen de AutoCAD (.dwg) o de cualquier programa que exporte DXF.
 * PLANO los convierte en trazos 2D por capa para verlos en la app. Son una capa de fondo aparte:
 * sus coordenadas son las del dibujo, no calzan con los recintos ni los hallazgos del `Plano`.
 */

/** Tope del archivo. Es el mismo que deja pasar Nginx (`client_max_body_size 15m`). */
export const LIMITE_CAD_BYTES = 15 * 1024 * 1024;

export const FormatoCad = z.enum(["dwg", "dxf"]);
export type FormatoCad = z.infer<typeof FormatoCad>;

/**
 * Texto del dibujo. Mismas coordenadas que los trazos; `alto` es la altura de la letra y `angulo`
 * va en grados, en el sentido del reloj (como `rotate` de SVG).
 */
export const TextoCad = z.object({
  x: z.number(),
  y: z.number(),
  alto: z.number().positive(),
  angulo: z.number(),
  texto: z.string().min(1).max(500),
});
export type TextoCad = z.infer<typeof TextoCad>;

/**
 * 3.25 · Un bloque insertado en el dibujo (símbolo de luminaria, enchufe, WC, rejilla…), con la caja que ocupa
 * en las mismas coordenadas que los trazos. Sus trazos siguen en `trazos` de cada capa; esto dice dónde va
 * cada símbolo y cómo se llama su bloque, para reconocer instalaciones al pasar el CAD al plano.
 */
export const SimboloCad = z.object({
  /** Nombre del bloque, como está en el archivo («LUMINARIA-60», «WC_Std»). */
  bloque: z.string().min(1).max(255),
  /** Centro de la caja. */
  x: z.number(),
  y: z.number(),
  ancho: z.number().min(0),
  largo: z.number().min(0),
  /** 0 si se insertó directo en el dibujo; 1 o más si va dentro de otro bloque. */
  anidado: z.int().min(0),
});
export type SimboloCad = z.infer<typeof SimboloCad>;

/**
 * Una capa del archivo. Las coordenadas parten en (0, 0) arriba a la izquierda, con y hacia abajo
 * (igual que `Plano`), en metros si `en_metros`; si no, en las unidades del dibujo.
 */
export const CapaCad = z.object({
  nombre: z.string().min(1).max(255),
  /** Encendida en el archivo: ni apagada ni congelada. El visor parte con ese estado. */
  visible: z.boolean(),
  /** Polilíneas abiertas: [x0, y0, x1, y1, ...]. Los arcos y curvas ya vienen en tramos. */
  trazos: z.array(z.array(z.number()).min(4)),
  textos: z.array(TextoCad),
  /** 3.25 · Bloques insertados en esta capa. No viene en los dibujos subidos antes. */
  simbolos: z.array(SimboloCad).optional(),
});
export type CapaCad = z.infer<typeof CapaCad>;

/** Lo que se lista de cada plano subido, sin los trazos. */
export const ResumenDibujoCad = z.object({
  id: Id,
  empresa_id: Id,
  obra_id: Id,
  /** Nombre del archivo, como lo subió la persona. */
  nombre: z.string().min(1).max(200),
  formato: FormatoCad,
  /** Versión del archivo, por ejemplo "AutoCAD 2018 (AC1032)", o null si no se supo. */
  version: z.string().nullable(),
  /** "m", "cm", "mm", "pulgadas", "pies" o "sin unidades". */
  unidades: z.string().min(1),
  /** Las coordenadas se pasaron a metros (el archivo dice sus unidades). */
  en_metros: z.boolean(),
  ancho: z.number().min(0),
  largo: z.number().min(0),
  /** Nombres de las capas que tienen algo dibujado. */
  capas: z.array(z.string()),
  /** Líneas, arcos, textos y demás que se dibujaron, contando los de bloques. */
  entidades: z.int().min(0),
  /** Lo que no se pudo dibujar o se simplificó, para mostrarlo tal cual. */
  avisos: z.array(z.string()),
  subido_por: PersonaRef,
  subido_en: FechaHora,
});
export type ResumenDibujoCad = z.infer<typeof ResumenDibujoCad>;

export const DibujoCad = ResumenDibujoCad.extend({ capas: z.array(CapaCad) });
export type DibujoCad = z.infer<typeof DibujoCad>;

/**
 * 3.23 · Pasar un plano CAD a `Plano`: a qué capa de MODUAR va cada capa del dibujo.
 * - `recintos`: polilíneas cerradas que son piezas (baño, cocina…); el texto que cae dentro les da nombre.
 * - `omitir`: no se usa (cotas, textos, ejes, mobiliario, achurados).
 * - una capa del plano: sus trazos pasan como muros, cañerías, canales o ductos.
 */
export const DestinoCapaCad = z.enum(["recintos", "arquitectura", "estructura", "electrica", "sanitaria", "clima", "gas", "omitir"]);
export type DestinoCapaCad = z.infer<typeof DestinoCapaCad>;

/**
 * Destino que se propone por el nombre de la capa (nombres comunes en Chile y en inglés, y prefijos
 * de la norma AIA: A- arquitectura, S- estructura, E- eléctrica, P- sanitaria, M- clima; gas por su nombre o IG-), o null si el
 * nombre no dice nada (por ejemplo "Z" o "CC1"). La persona lo cambia.
 */
export function destinoCapaCadConocido(nombre: string): DestinoCapaCad | null {
  const n = nombre.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (/cota|dim|text|rotulo|eje|grid|achur|hatch|mueble|mobil|furn|defpoints|viewport|marco|norte|simbol|logo|applian|artefac|electrodom|equipamiento|vegeta|arbol|tree|auto|car\b/.test(n)) return "omitir";
  // Vistas que no son planta (elevaciones, cortes, detalles, techumbre), leyendas, notas, viñeta y la planta de otro piso como referencia.
  // Equipos y proyecciones de arquitectura (A-EQUIPOS, A-PROYECCIONES): dibujos de muebles y líneas de lo que va arriba.
  if (/^a[-_ ].*(equipo|proyecc)|(^|[^a-z])proyecc/.test(n)) return "omitir";
  if (/elev|fachad|corte|detal|(^|[^a-z])(sect|section|detl|elev)([^a-z]|$)|leyend|legend|anot|annot|(^|[^a-z])anno([^a-z]|$)|(^|[^a-z])notas?([^a-z]|$)|(^|[^a-z])notes?([^a-z]|$)|titulo|title|border|vineta|planta (inferior|superior)|referenc|(^|[^a-z])tramas?([^a-z]|$)|cubierta|techumbre|limates|limahoya|canalon|gutter|roof|(^|[^a-z])tejas?([^a-z]|$)/.test(n)) return "omitir";
  if (/recint|room|espacio|space|area|zona|habit|local/.test(n)) return "recintos";
  if (/elec|ilumin|alumbr|enchuf|fuerza|corrient|tablero|canaliz|luminar|interrup|datos|cctv|telefon|citofon|lighting|^e[-_ ]|^i\.?e[-_ .]/.test(n)) return "electrica";
  // 3.25 · Gas antes que sanitaria: «AGUA Y GAS» queda en sanitaria, «GAS» o «RED GN» en gas.
  if (!/agua|sanit|alcant/.test(n) && /(^|[^a-z])(gas|glp|gn|gl)([^a-z]|$)|gas natural|gas licuado|^i\.?g[-_ .]/.test(n)) return "gas";
  if (/sanit|agua|alcant|desag|plum|hidra|cañer|caner|tuber|pvc|incendio|red (humeda|seca)|sprinkler|rocia|pluvial|^p[-_ ]|^ap([-_ ]|$)|^af([-_ ]|$)|^acs?([-_ ]|$)|^alc([-_ ]|$)|^all([-_ ]|$)|^ll[-_ ]|^i\.?s[-_ .]/.test(n)) return "sanitaria";
  if (/clima|hvac|ventil|ducto|aire|calef|extrac|inyecc|refriger|split|(^|[^a-z])vr[vf]([^a-z]|$)|difusor|^m[-_ ]|^i\.?c[-_ .]/.test(n)) return "clima";
  if (/estruc|struct|pilar|column|viga|losa|fundac|hormig|^s[-_ ]/.test(n)) return "estructura";
  if (/muro|wall|tabiq|arq|puerta|door|ventan|window|escal|stair|abertura|carpinter|cancel|vidrio|cristal|curtain|(^|[^a-z])vanos?([^a-z]|$)|glaz|^a[-_ ]|^0$/.test(n)) return "arquitectura";
  return null;
}

/** Destino propuesto para una capa sola: lo que no se reconoce va a arquitectura. */
export function destinoCapaCad(nombre: string): DestinoCapaCad {
  return destinoCapaCadConocido(nombre) ?? "arquitectura";
}

/**
 * Destinos propuestos para todas las capas de un dibujo. Las que no se reconocen van a arquitectura solo
 * si el dibujo no tiene otra capa de muros; si la tiene, quedan en "omitir" (suelen ser ayudas de dibujo).
 */
export function destinosCapasCad(nombres: readonly string[]): Record<string, DestinoCapaCad> {
  const conocidos = nombres.map((n) => [n, destinoCapaCadConocido(n)] as const);
  const hayMuros = conocidos.some(([n, d]) => d === "arquitectura" && !/puerta|door|ventan|window|escal|stair|abertura|carpinter|cancel|vidrio|cristal|vano|glaz/i.test(n));
  return Object.fromEntries(conocidos.map(([n, d]) => [n, d ?? (hayMuros ? "omitir" : "arquitectura")]));
}

/** Metros que vale una unidad de cada `unidades` de `ResumenDibujoCad`. */
export const METROS_POR_UNIDAD: Record<string, number> = { m: 1, dm: 0.1, cm: 0.01, mm: 0.001, pulgadas: 0.0254, pies: 0.3048 };

export const EntradaPlanoDesdeCad = z.strictObject({
  obra_id: Id,
  /** Número del piso que dibuja el CAD (1 = planta baja, negativos = subterráneos). Con varias plantas, el de la primera. */
  nivel: z.int().min(-9).max(99).default(1),
  /** Altura de piso a cielo, en metros. */
  altura: z.number().positive().max(10).default(2.4),
  /** true: el plano de la obra queda solo con este piso. false: se agrega (o reemplaza) este piso al plano que ya hay. */
  reemplazar: z.boolean().default(false),
  /** Destino de cada capa por nombre. Las que no vengan usan `destinoCapaCad`. */
  capas: z.record(z.string(), DestinoCapaCad).default({}),
  /** Metros por unidad del archivo original (0.001 = mm). Gana sobre lo que dice el archivo, que a veces viene mal. */
  escala: z.number().positive().max(10).optional(),
  /**
   * true: si el dibujo trae varias plantas lado a lado (o una debajo de otra), cada una va a su piso, desde
   * `nivel` hacia arriba, alineadas por la escalera. false: todo el dibujo va a `nivel`.
   */
  separar_plantas: z.boolean().default(true),
});
export type EntradaPlanoDesdeCad = z.input<typeof EntradaPlanoDesdeCad>;
