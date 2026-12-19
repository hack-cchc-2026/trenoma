import type { Registro } from "@trenoma/contracts";

const ZONA = "America/Santiago";
const dia = new Intl.DateTimeFormat("en-CA", { timeZone: ZONA, year: "numeric", month: "2-digit", day: "2-digit" });
const hora = new Intl.DateTimeFormat("es-CL", { timeZone: ZONA, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const fecha = new Intl.DateTimeFormat("es-CL", { timeZone: ZONA, day: "numeric", month: "short" });

/** "Hoy 10:14", "Ayer 19:02" o "17 dic 19:02", siempre en hora de Chile. */
export function cuandoLegible(cuando: string, ahora: Date): string {
  const momento = new Date(cuando);
  const hoy = dia.format(ahora);
  const ayer = dia.format(new Date(ahora.getTime() - 24 * 60 * 60 * 1000));
  const d = dia.format(momento);
  const prefijo = d === hoy ? "Hoy" : d === ayer ? "Ayer" : fecha.format(momento).replace(".", "");
  return `${prefijo} ${hora.format(momento)}`;
}

/** Del más nuevo al más antiguo, comparando instantes (no texto: las horas pueden venir con otra zona). */
export const masNuevoPrimero = (registro: Registro[]) =>
  [...registro].sort((a, b) => new Date(b.cuando).getTime() - new Date(a.cuando).getTime());
