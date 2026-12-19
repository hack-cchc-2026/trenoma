import { z } from "zod";
import { Especialidad, Id } from "./comun.ts";

export const Empresa = z.object({ id: Id, nombre: z.string().min(1) });
export type Empresa = z.infer<typeof Empresa>;

export const Obra = z.object({ id: Id, empresa_id: Id, nombre: z.string().min(1) });
export type Obra = z.infer<typeof Obra>;

export const Partida = z.object({
  id: Id,
  empresa_id: Id,
  obra_id: Id,
  /** "3.2.1" */
  codigo: z.string().min(1),
  /** "Impermeabilización" */
  nombre: z.string().min(1),
  especialidad: Especialidad,
});
export type Partida = z.infer<typeof Partida>;

export const Trabajador = z.object({
  id: Id,
  nombre: z.string().min(1),
  disponible: z.boolean(),
});
export type Trabajador = z.infer<typeof Trabajador>;

export const Cuadrilla = z.object({
  id: Id,
  empresa_id: Id,
  obra_id: Id,
  /** "Cuadrilla Sanitaria 1" */
  nombre: z.string().min(1),
  especialidad: Especialidad,
  trabajadores: z.array(Trabajador),
});
export type Cuadrilla = z.infer<typeof Cuadrilla>;

/** Fila de la planilla de recintos, ya leída. Es la entrada del generador de plano. */
export const FilaRecinto = z.strictObject({
  /** "D-304-B": único en la obra. */
  codigo: z.string().min(1),
  /** "D-304 · Baño" */
  nombre: z.string().min(1),
  nivel: z.int(),
  m2: z.number().positive(),
});
export type FilaRecinto = z.infer<typeof FilaRecinto>;
