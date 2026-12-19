import { z } from "zod";
import { FechaHora, Id } from "./comun.ts";

/**
 * Todo en metros. Origen arriba a la izquierda, x hacia la derecha, y hacia abajo
 * (igual que SVG). En three.js, y del plano pasa a ser z.
 */
export const Punto = z.object({ x: z.number(), y: z.number() });
export type Punto = z.infer<typeof Punto>;

/** Capas que se prenden y apagan en el visor. Los recintos van aparte, en `Plano.recintos`. */
export const CapaPlanoId = z.enum(["arquitectura", "estructura", "electrica", "sanitaria", "clima", "gas"]);
export type CapaPlanoId = z.infer<typeof CapaPlanoId>;

const baseElemento = {
  id: Id,
  nivel: z.int(),
  /** Altura desde el piso del nivel donde parte el elemento. */
  base: z.number().min(0),
  /**
   * 3.25 · Qué es, en las capas de instalaciones: "Luminaria", "Enchufe", "Agua fría", "WC", "Ducto"…
   * (ver `instalaciones.ts`). Lo pone PLANO al leer un CAD o un IFC; sin él, el visor usa el nombre de la capa.
   */
  tipo: z.string().min(1).max(60).optional(),
  /**
   * 3.25 · Recintos (`Recinto.id`) donde está el elemento, primero el que tiene la mayor parte. Vacío si
   * queda fuera de todos. Lo calcula `ubicarInstalaciones`; si no viene, se calcula con `recintosDeElemento`.
   */
  recintos: z.array(Id).optional(),
};

export const ElementoPlano = z.discriminatedUnion("forma", [
  /** Muros, pilares, equipos: se extruyen en 3D. El polígono se cierra solo. */
  z.object({
    ...baseElemento,
    forma: z.literal("poligono"),
    puntos: z.array(Punto).min(3),
    altura: z.number().positive(),
  }),
  /** Cañerías, canalizaciones, ductos. */
  z.object({
    ...baseElemento,
    forma: z.literal("linea"),
    puntos: z.array(Punto).min(2),
  }),
]);
export type ElementoPlano = z.infer<typeof ElementoPlano>;

export const CapaPlano = z.object({ id: CapaPlanoId, elementos: z.array(ElementoPlano) });
export type CapaPlano = z.infer<typeof CapaPlano>;

export const Nivel = z.object({
  numero: z.int(),
  /** "Piso 3" */
  nombre: z.string().min(1),
  /** Altura del piso respecto del nivel 0 de la obra. */
  cota: z.number(),
  /** Altura de piso a cielo. */
  altura: z.number().positive(),
});
export type Nivel = z.infer<typeof Nivel>;

export const Recinto = z.object({
  id: Id,
  codigo: z.string().min(1),
  nombre: z.string().min(1),
  nivel: z.int(),
  m2: z.number().positive(),
  poligono: z.array(Punto).min(3),
});
export type Recinto = z.infer<typeof Recinto>;

export const Plano = z.object({
  id: Id,
  empresa_id: Id,
  obra_id: Id,
  /** Tamaño total, para el viewBox del SVG. */
  ancho: z.number().positive(),
  largo: z.number().positive(),
  niveles: z.array(Nivel).min(1),
  recintos: z.array(Recinto).min(1),
  capas: z.array(CapaPlano),
  /** false = "Propuesta · validar con profesional". */
  validado: z.boolean(),
  creado_en: FechaHora,
});
export type Plano = z.infer<typeof Plano>;
