import { z } from "zod";
import { Especialidad, Id, Rol } from "./comun.ts";

export const Empresa = z.object({ id: Id, nombre: z.string().min(1) });
export type Empresa = z.infer<typeof Empresa>;

/**
 * Proyecto de la empresa ("Condominio Los Aromos"). Agrupa varias construcciones: cada una es
 * una `Obra`, con su plano, partidas, cuadrillas y hallazgos.
 */
export const Proyecto = z.object({
  id: Id,
  empresa_id: Id,
  nombre: z.string().min(1),
  /** "Ñuñoa, Santiago" */
  ubicacion: z.string().min(1).nullable(),
  descripcion: z.string().min(1).nullable(),
});
export type Proyecto = z.infer<typeof Proyecto>;

/** Una construcción de un proyecto ("Edificio Los Aromos", "Torre B"). */
export const Obra = z.object({
  id: Id,
  empresa_id: Id,
  nombre: z.string().min(1),
  /** null solo en obras creadas antes de los proyectos. */
  proyecto_id: Id.nullable().optional(),
});
export type Obra = z.infer<typeof Obra>;

/** Crean proyectos y agregan construcciones (igual que la regla `app.gestiona_proyectos()` de la base). */
export const gestionanProyectos: Rol[] = ["jefa_obra", "administrador_contrato"];

const Texto = (max: number) => z.string().trim().min(1).max(max);
const Opcional = (max: number) =>
  z.string().trim().max(max).transform((t) => (t === "" ? null : t)).nullable().optional();

export const EntradaProyecto = z.strictObject({
  nombre: Texto(80),
  ubicacion: Opcional(80),
  descripcion: Opcional(240),
});
export type EntradaProyecto = z.infer<typeof EntradaProyecto>;

export const EntradaConstruccion = z.strictObject({ proyecto_id: Id, nombre: Texto(80) });
export type EntradaConstruccion = z.infer<typeof EntradaConstruccion>;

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
  /** "D-204-B": único en la obra. */
  codigo: z.string().min(1),
  /** "D-204 · Baño" */
  nombre: z.string().min(1),
  nivel: z.int(),
  m2: z.number().positive(),
});
export type FilaRecinto = z.infer<typeof FilaRecinto>;
