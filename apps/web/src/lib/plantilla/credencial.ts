/** Credencial del trabajador en la app de teléfono (3.29), contra el agente: `API.crearCredencial` y `API.anularCredencial`. */
import { API, CredencialNueva, Listo } from "@trenoma/contracts";
import qrcode from "qrcode-generator";
import { llamar, type Mensajes } from "../registro/api.ts";

interface Sesion {
  /** JWT del login. La empresa y el rol salen de ahí. */
  token: string;
  base: string;
}

const MENSAJES: Mensajes = {
  sin_sesion: "Tu sesión venció. Vuelve a entrar.",
  sin_permiso: "Solo la jefa de obra u oficina técnica entregan credenciales.",
  no_existe: "Ese trabajador ya no está en la obra. Recarga la pantalla.",
};
const SIN_CONFIRMAR = "No se sabe si el cambio quedó guardado. Revisa la señal y vuelve a intentar.";

export const pedirCredencial = (s: Sesion, trabajador_id: string): Promise<CredencialNueva> =>
  llamar(API.crearCredencial.ruta, s, CredencialNueva, { method: API.crearCredencial.metodo, body: JSON.stringify({ trabajador_id }) }, SIN_CONFIRMAR, MENSAJES);

export const pedirAnular = (s: Sesion, trabajador_id: string): Promise<Listo> =>
  llamar(API.anularCredencial.ruta.replace(":trabajador_id", encodeURIComponent(trabajador_id)), s, Listo, { method: API.anularCredencial.metodo }, SIN_CONFIRMAR, MENSAJES);

/** Cómo va la credencial de alguien. El código y la llave no se pueden leer: la base guarda solo su huella. */
export interface CredencialFila {
  activada_en: string | null;
  codigo_vence: string | null;
}

export type EstadoCredencial = "sin_credencial" | "por_activar" | "vencida" | "activa";

export function estadoCredencial(c: CredencialFila | null | undefined, ahora: number): EstadoCredencial {
  if (!c) return "sin_credencial";
  if (c.activada_en) return "activa";
  return c.codigo_vence && Date.parse(c.codigo_vence) > ahora ? "por_activar" : "vencida";
}

/** El QR que abre la app con el código puesto, como filas de "0" y "1" (lo dibuja `trazoQR`). */
export function qrActivacion(codigo: string): string[] {
  const qr = qrcode(0, "M");
  qr.addData(`moduar://activar?codigo=${codigo}`);
  qr.make();
  const lado = qr.getModuleCount();
  return Array.from({ length: lado }, (_, f) => Array.from({ length: lado }, (_, c) => (qr.isDark(f, c) ? "1" : "0")).join(""));
}
