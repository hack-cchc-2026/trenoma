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
