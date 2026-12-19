import { z } from "zod";
import { Id, Rol } from "./comun.ts";

/**
 * Datos del JWT que usan los servicios, después de verificar la firma.
 * Es la única fuente de `empresa_id` y `rol`: nunca se leen del cuerpo, la URL ni el chat.
 */
export const Token = z.object({
  /** Id del usuario. */
  sub: Id,
  nombre: z.string().min(1),
  empresa_id: Id,
  rol: Rol,
  /** Vencimiento, en segundos. */
  exp: z.int().positive(),
});
export type Token = z.infer<typeof Token>;
