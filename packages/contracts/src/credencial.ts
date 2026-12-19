import { z } from "zod";
import { Especialidad, FechaHora, Id, PersonaRef } from "./comun.ts";

/**
 * Credencial del trabajador en la app de teléfono (3.29, repo `moduar-app`).
 *
 * 1. La jefa u oficina técnica crea la credencial en la web: sale un código de un solo uso.
 * 2. El trabajador lo escribe en la app (`activarCredencial`) y su celular recibe una llave.
 * 3. La app firma un QR nuevo cada 30 segundos, sin necesitar señal.
 * 4. Alguien con cuenta lo escanea en la entrada (`escanearCredencial`) y queda la llegada o la salida.
 *
 * El QR es `MODUAR1.<credencial>.<paso>.<firma>`: `paso` son los segundos desde 1970 divididos en 30, y `firma` los
 * primeros 22 caracteres de HMAC-SHA256(`<credencial>.<paso>`) en base64url. La clave es SHA-256("moduar-qr:" + llave)
 * en hexadecimal, usada como texto.
 */
export const PASO_QR_MS = 30_000;

/** Con o sin guion, en mayúsculas o minúsculas. */
export const EntradaActivar = z.strictObject({ codigo: z.string().trim().min(10).max(20) });
export type EntradaActivar = z.infer<typeof EntradaActivar>;

/** Lo que muestra la credencial. Se pide con `Authorization: Bearer <llave>`. */
export const Credencial = z.object({
  id: Id,
  trabajador: PersonaRef,
  cargo: z.string().nullable(),
  cuadrilla: z.string().min(1),
  especialidad: Especialidad,
  obra: z.string().min(1),
  empresa: z.string().min(1),
  /** null si no está en la obra ahora. */
  llego_en: FechaHora.nullable(),
  /** Últimas llegadas y salidas, la más nueva primero. */
  asistencia: z.array(z.object({ entrada: FechaHora, salida: FechaHora.nullable() })),
  /** Hora del servidor: la app corrige el reloj del celular con ella. */
  ahora: FechaHora,
});
export type Credencial = z.infer<typeof Credencial>;

export const CredencialActivada = z.object({ llave: z.string().min(40), credencial: Credencial });
export type CredencialActivada = z.infer<typeof CredencialActivada>;

export const EntradaCredencial = z.strictObject({ trabajador_id: Id });
export type EntradaCredencial = z.infer<typeof EntradaCredencial>;

/** El código se muestra una sola vez: en la base queda solo su huella. */
export const CredencialNueva = z.object({ codigo: z.string().min(10), vence_en: FechaHora });
export type CredencialNueva = z.infer<typeof CredencialNueva>;

export const EntradaEscaneo = z.strictObject({ obra_id: Id, qr: z.string().min(1).max(200), presente: z.boolean() });
export type EntradaEscaneo = z.infer<typeof EntradaEscaneo>;

export const ResultadoEscaneo = z.object({
  trabajador: PersonaRef,
  cuadrilla: z.string().min(1),
  presente: z.boolean(),
  /** Ya estaba marcado así: no se guardó de nuevo. */
  ya_estaba: z.boolean(),
  cuando: FechaHora,
});
export type ResultadoEscaneo = z.infer<typeof ResultadoEscaneo>;
