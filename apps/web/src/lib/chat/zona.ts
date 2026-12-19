/**
 * 3.31 · El recinto que la persona marca en el plano al reportar. Sin React ni Next.
 */
import type { Recinto, ZonaMarcada } from "@trenoma/contracts";
import type { MensajeObra } from "./mensajes.ts";

export const RUTA_PLANO_CHAT = "/reportar/plano";

/** Herramienta del agente (services/agente) que le muestra el mapa a la persona. */
export const PEDIR_ZONA = "pedir_zona";

/** Lo que escribe la app cuando la persona responde tocando el mapa. */
export const NO_SE_DONDE = "No sé el lugar exacto.";

export const zonaDeRecinto = ({ id, codigo, nombre, nivel }: Recinto): ZonaMarcada => ({ recinto_id: id, codigo, nombre, nivel });

/** "D-204-B · Baño": el código y el nombre sin repetir el depto. */
export function etiquetaZona({ codigo, nombre }: Pick<ZonaMarcada, "codigo" | "nombre">): string {
  const corto = nombre.split(" · ").at(-1) ?? nombre;
  return corto === codigo ? codigo : `${codigo} · ${corto}`;
}

/** El agente le pidió a la persona marcar el lugar en este mensaje. */
export const pideZona = (mensaje: Pick<MensajeObra, "role" | "parts"> | undefined): boolean =>
  mensaje?.role === "assistant" &&
  (mensaje.parts as { type: string; toolName?: string; state?: string }[]).some((p) => (p.toolName ?? p.type.replace(/^tool-/, "")) === PEDIR_ZONA && p.state === "output-available");
