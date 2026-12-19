import { z } from "zod";
import { FechaHora, Id, Rol } from "./comun.ts";

export const AccionRegistro = z.enum([
  "proponer",
  "aprobar",
  "cambiar",
  "rechazar",
  "cerrar",
  "pausar_agente",
  "reanudar_agente",
  "generar_plano",
  /** 3.28 · La jefa saca una asignación y la devuelve a la bandeja. */
  "deshacer",
  "cambiar_autonomia",
]);
export type AccionRegistro = z.infer<typeof AccionRegistro>;

export const Quien = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("persona"), id: Id, nombre: z.string().min(1), rol: Rol }),
  z.object({ tipo: z.literal("agente") }),
]);
export type Quien = z.infer<typeof Quien>;

/** Bitácora: solo se agrega, nunca se edita ni se borra. */
export const Registro = z.object({
  id: Id,
  empresa_id: Id,
  obra_id: Id,
  hallazgo_id: Id.nullable(),
  quien: Quien,
  accion: AccionRegistro,
  /** Frase para mostrar: "cambió H-029 de rojo a amarillo". */
  que: z.string().min(1),
  cuando: FechaHora,
  por_que: z.string().min(1).nullable(),
});
export type Registro = z.infer<typeof Registro>;
