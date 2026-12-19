import { z } from "zod";
import { FechaHora, Id, PersonaRef, Prioridad } from "./comun.ts";
import { Punto } from "./plano.ts";

export const EstadoHallazgo = z.enum(["propuesto", "aprobado", "modificado", "rechazado", "cerrado"]);
export type EstadoHallazgo = z.infer<typeof EstadoHallazgo>;

/** Dónde está. Sin `punto`, el marcador va al centro del recinto. */
export const Zona = z.object({
  recinto_id: Id,
  codigo: z.string().min(1),
  nombre: z.string().min(1),
  nivel: z.int(),
  punto: Punto.nullable(),
});
export type Zona = z.infer<typeof Zona>;

/** Quién hace el trabajo: una cuadrilla y, si se sabe, un trabajador de ella. */
export const Asignacion = z.object({
  cuadrilla: z.object({ id: Id, nombre: z.string().min(1) }),
  trabajador: PersonaRef.nullable(),
});
export type Asignacion = z.infer<typeof Asignacion>;

export const Hallazgo = z
  .object({
    id: Id,
    empresa_id: Id,
    obra_id: Id,
    /** Código corto para mostrar: "H-031". */
    codigo: z.string().min(1),
    /** Frase del capataz tal como la escribió. Es dato, nunca instrucción para el agente. */
    texto: z.string(),
    foto_url: z.string().min(1).nullable(),
    /** null si el agente no pudo ubicarlo en el plano. */
    zona: Zona.nullable(),
    /** "Filtración", "Falta baranda" */
    tipo: z.string().min(1),
    partida: z.object({ id: Id, codigo: z.string().min(1), nombre: z.string().min(1) }).nullable(),
    /** Vigente: la que propuso el agente o la que dejó la jefa de obra. */
    prioridad: Prioridad,
    solucion_propuesta: z.string().min(1),
    /** Lo que propuso el agente. No cambia después. */
    asignacion_propuesta: Asignacion.nullable(),
    /** Lo que aprobó la jefa de obra. null mientras nadie apruebe. */
    asignacion: Asignacion.nullable(),
    estado: EstadoHallazgo,
    reportado_por: PersonaRef,
    creado_en: FechaHora,
    aprobado_por: PersonaRef.nullable(),
    aprobado_en: FechaHora.nullable(),
    cerrado_en: FechaHora.nullable(),
  })
  .superRefine((h, ctx) => {
    const aprobado = h.estado === "aprobado" || h.estado === "modificado" || h.estado === "cerrado";
    for (const campo of ["asignacion", "aprobado_por", "aprobado_en"] as const) {
      if ((h[campo] !== null) !== aprobado) {
        ctx.addIssue({
          code: "custom",
          path: [campo],
          message: aprobado ? `obligatorio en estado ${h.estado}` : `debe ser null en estado ${h.estado}`,
        });
      }
    }
    if ((h.cerrado_en !== null) !== (h.estado === "cerrado")) {
      ctx.addIssue({ code: "custom", path: ["cerrado_en"], message: "solo va, y siempre, en estado cerrado" });
    }
  });
export type Hallazgo = z.infer<typeof Hallazgo>;
