import { z } from "zod";
import { FechaHora, Id, PersonaRef, Rol } from "./comun.ts";

/**
 * Deja un celular de Chile en solo dígitos con el 56 adelante: "+56 9 1234 5678", "9 1234 5678" y
 * "56912345678" quedan "56912345678". Lo que no se puede entender queda en dígitos, para que falle la validación.
 */
export function normalizarCelular(texto: string): string {
  const digitos = texto.replace(/\D/g, "");
  if (digitos.length === 9 && digitos.startsWith("9")) return `56${digitos}`;
  if (digitos.length === 8) return `569${digitos}`;
  return digitos;
}

/** Celular de Chile para WhatsApp: siempre "569" y 8 dígitos. */
export const CelularChile = z
  .string()
  .trim()
  .max(30)
  .transform(normalizarCelular)
  .refine((t) => /^569\d{8}$/.test(t), "Escribe un celular de Chile: +56 9 y 8 dígitos");

/** El WhatsApp de una persona de la empresa. */
export const NumeroWhatsApp = z.object({
  usuario: PersonaRef,
  rol: Rol,
  /** "56912345678", o null si no tiene. */
  telefono: z.string().nullable(),
  /** Viene del .env del servidor: no se cambia desde la pantalla. */
  fijo: z.boolean(),
  actualizado_por: PersonaRef.nullable(),
  actualizado_en: FechaHora.nullable(),
});
export type NumeroWhatsApp = z.infer<typeof NumeroWhatsApp>;

export const EstadoWhatsApp = z.object({
  /** El puente está vinculado a WhatsApp y recibiendo mensajes. */
  conectado: z.boolean(),
  /** Número al que se le escribe al agente, o null si no está vinculado. */
  numero_agente: z.string().nullable(),
  mio: NumeroWhatsApp,
  /** Toda la empresa. Solo para la jefa de obra; null para el resto. */
  equipo: z.array(NumeroWhatsApp).nullable(),
});
export type EstadoWhatsApp = z.infer<typeof EstadoWhatsApp>;

/**
 * Guardar o borrar (`telefono: null`) un número. Sin `usuario_id`, es el propio.
 * Para otra persona hay que ser jefa de obra de su misma empresa.
 */
export const EntradaWhatsApp = z.strictObject({
  usuario_id: Id.optional(),
  telefono: CelularChile.nullable(),
});
export type EntradaWhatsApp = z.input<typeof EntradaWhatsApp>;
