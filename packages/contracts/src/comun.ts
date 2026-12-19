import { z } from "zod";

export const Id = z.string().min(1);

/** Fecha y hora ISO 8601 con zona: "2026-12-19T09:42:00-03:00" o terminada en Z. */
export const FechaHora = z.iso.datetime({ offset: true });

export const Rol = z.enum([
  "jefa_obra",
  "capataz",
  "prevencionista",
  "oficina_tecnica",
  "administrador_contrato",
  "bodeguero",
]);
export type Rol = z.infer<typeof Rol>;

/** Semáforo y nivel de servicio: rojo = hoy, amarillo = esta semana, verde = leve. */
export const Prioridad = z.enum(["rojo", "amarillo", "verde"]);
export type Prioridad = z.infer<typeof Prioridad>;

/** Cruza partidas con cuadrillas: la cuadrilla debe ser de la especialidad de la partida. */
export const Especialidad = z.enum([
  "obra_gruesa",
  "terminaciones",
  "electrica",
  "sanitaria",
  "clima",
  "seguridad",
]);
export type Especialidad = z.infer<typeof Especialidad>;

/** Persona citada en un hallazgo o registro. */
export const PersonaRef = z.object({ id: Id, nombre: z.string().min(1) });
export type PersonaRef = z.infer<typeof PersonaRef>;
