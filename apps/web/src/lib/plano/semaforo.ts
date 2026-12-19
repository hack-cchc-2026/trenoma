/**
 * Semáforo y lista priorizada del día (tarea 2.3), sin React: sirve para el plano 2D, el 3D y la lista.
 *
 * Nivel de servicio, igual que el agente (`services/agente/src/prioridad.ts`) y la base
 * (`vence_en` y `servicio` de `hallazgo_contrato`, migración 0006): rojo = hoy (vence al terminar el día
 * del reporte en Chile), amarillo = esta semana (7 días), verde = leve (30 días). La API del agente entrega
 * solo el `Hallazgo` del contrato, sin esas columnas, así que aquí se calcula con la misma regla.
 */
import type { Hallazgo, Plano, Prioridad } from "@trenoma/contracts";
import { ESTADOS_ABIERTOS } from "./geometria.ts";

export const ZONA_HORARIA = "America/Santiago";

/** Días que tiene la cuadrilla para resolverlo, contados desde el día del reporte. */
export const DIAS_SERVICIO: Record<Prioridad, number> = { rojo: 0, amarillo: 7, verde: 30 };

const PESO: Record<Prioridad, number> = { rojo: 3, amarillo: 2, verde: 1 };

/** Todas las prioridades prendidas: así parte el filtro del plano. */
export const TODAS_PRIORIDADES: Readonly<Record<Prioridad, boolean>> = { rojo: true, amarillo: true, verde: true };
export type FiltroSemaforo = Record<Prioridad, boolean>;

export const estaAbierto = (h: Hallazgo) => ESTADOS_ABIERTOS.has(h.estado);

/** Deja solo los hallazgos de los colores prendidos. */
export function filtrarPorSemaforo(hallazgos: Hallazgo[], filtro: FiltroSemaforo): Hallazgo[] {
  return hallazgos.filter((h) => filtro[h.prioridad]);
}

/** Cuántos hallazgos abiertos hay de cada color. */
export function contarPorPrioridad(hallazgos: Iterable<{ prioridad: Prioridad; estado?: Hallazgo["estado"] }>): Record<Prioridad, number> {
  const cuenta = { rojo: 0, amarillo: 0, verde: 0 };
  for (const h of hallazgos) if (!h.estado || ESTADOS_ABIERTOS.has(h.estado)) cuenta[h.prioridad]++;
  return cuenta;
}

/** Fecha del día en Chile, "2026-12-19". */
export function diaEnChile(fecha: Date | string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: ZONA_HORARIA, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(fecha),
  );
}

/** Suma días a una fecha "AAAA-MM-DD" (sin horas, así no la mueve el cambio de hora). */
export function sumarDias(dia: string, dias: number): string {
  const [a, m, d] = dia.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
}

/** Días entre dos fechas "AAAA-MM-DD": positivo si `hasta` es después. */
export function diasEntre(desde: string, hasta: string): number {
  return Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000);
}

export interface NivelServicio {
  /** Cuándo vence. Mismo cálculo que `vence_en` de la base (`db/migrations/0006`). */
  vence: Date;
  /** Días de calendario en Chile desde hoy hasta el día en que vence (0 = hoy, negativo = ya pasó). */
  faltan: number;
  vencido: boolean;
  /** Abierto y le quedan menos de 2 horas (rojo) o menos de 1 día (amarillo y verde), como `servicio = por_vencer`. */
  porVencer: boolean;
  /** "Vence hoy", "Vence mañana", "Vence en 3 días", "Venció ayer", "Venció hace 2 días". */
  texto: string;
}

const HORA = 3_600_000;

/** Desfase de Chile en una fecha, como "-03:00" (verano) o "-04:00" (invierno). */
function desfaseChile(fecha: Date): string {
  const nombre = new Intl.DateTimeFormat("en-US", { timeZone: ZONA_HORARIA, timeZoneName: "longOffset" })
    .formatToParts(fecha)
    .find((p) => p.type === "timeZoneName")?.value;
  const m = nombre?.match(/GMT([+-]\d{2}:\d{2})/);
  return m ? m[1]! : "-03:00";
}

/** Medianoche (inicio) de un día "AAAA-MM-DD" en Chile. */
function inicioDelDia(dia: string): Date {
  return new Date(`${dia}T00:00:00${desfaseChile(new Date(`${dia}T12:00:00Z`))}`);
}

/**
 * Vencimiento según la prioridad vigente, igual que `app.vence_en` de la base: rojo al terminar el día
 * del reporte en Chile; amarillo 7 días y verde 30 días después del reporte.
 */
export function venceEn(h: Pick<Hallazgo, "prioridad" | "creado_en">): Date {
  if (h.prioridad === "rojo") return inicioDelDia(sumarDias(diaEnChile(h.creado_en), 1));
  return new Date(Date.parse(h.creado_en) + DIAS_SERVICIO[h.prioridad] * 24 * HORA);
}

export function nivelDeServicio(h: Pick<Hallazgo, "prioridad" | "creado_en">, ahora: Date = new Date()): NivelServicio {
  const vence = venceEn(h);
  const resta = vence.getTime() - ahora.getTime();
  const vencido = resta < 0;
  // Un rojo vence a las 00:00 del día siguiente: para la cuadrilla, "hoy".
  const diaVence = h.prioridad === "rojo" ? diaEnChile(new Date(vence.getTime() - 1)) : diaEnChile(vence);
  const faltan = diasEntre(diaEnChile(ahora), diaVence);
  const porVencer = !vencido && resta < (h.prioridad === "rojo" ? 2 * HORA : 24 * HORA);
  return { vence, faltan, vencido, porVencer, texto: textoPlazo(faltan, vencido) };
}

function textoPlazo(faltan: number, vencido: boolean): string {
  if (vencido) {
    if (faltan >= 0) return "Venció hoy";
    if (faltan === -1) return "Venció ayer";
    return `Venció hace ${-faltan} días`;
  }
  if (faltan <= 0) return "Vence hoy";
  if (faltan === 1) return "Vence mañana";
  return `Vence en ${faltan} días`;
}

export interface ItemDia {
  hallazgo: Hallazgo;
  servicio: NivelServicio;
}

/**
 * Lista priorizada del día: hallazgos abiertos (propuesto, aprobado, modificado),
 * primero los rojos, luego amarillos y verdes; dentro de cada color, el más antiguo primero.
 * Rechazados y cerrados no entran.
 */
export function listaDelDia(hallazgos: Hallazgo[], ahora: Date = new Date()): ItemDia[] {
  return hallazgos
    .filter(estaAbierto)
    .sort((a, b) => PESO[b.prioridad] - PESO[a.prioridad] || Date.parse(a.creado_en) - Date.parse(b.creado_en) || a.codigo.localeCompare(b.codigo))
    .map((hallazgo) => ({ hallazgo, servicio: nivelDeServicio(hallazgo, ahora) }));
}

/** Resumen para el encabezado de la lista: abiertos, vencidos y por color. */
export function resumenDelDia(items: ItemDia[]) {
  return {
    abiertos: items.length,
    vencidos: items.filter((i) => i.servicio.vencido).length,
    porPrioridad: contarPorPrioridad(items.map((i) => i.hallazgo)),
  };
}

/** Hora corta del reporte: "09:42" si fue hoy, "ayer 17:10" o "16 dic 17:10". */
export function horaDelReporte(creadoEn: string, ahora: Date = new Date()): string {
  const hora = new Intl.DateTimeFormat("es-CL", { timeZone: ZONA_HORARIA, hour: "2-digit", minute: "2-digit", hour12: false }).format(
    new Date(creadoEn),
  );
  const dias = diasEntre(diaEnChile(creadoEn), diaEnChile(ahora));
  if (dias === 0) return hora;
  if (dias === 1) return `ayer ${hora}`;
  const fecha = new Intl.DateTimeFormat("es-CL", { timeZone: ZONA_HORARIA, day: "numeric", month: "short" })
    .format(new Date(creadoEn))
    .replace(".", "");
  return `${fecha} ${hora}`;
}

/** Fecha larga para el título: "sábado 19 de diciembre". */
export function fechaDelDia(ahora: Date = new Date()): string {
  return new Intl.DateTimeFormat("es-CL", { timeZone: ZONA_HORARIA, weekday: "long", day: "numeric", month: "long" }).format(ahora);
}

/**
 * Piso donde cae un hallazgo en este plano, o null si no se puede ubicar. Busca el recinto por id y,
 * si no, por código (la base y el plano generado usan ids distintos), igual que `hallazgosDelNivel`.
 */
export function nivelDelHallazgo(plano: Plano, h: Hallazgo): number | null {
  if (!h.zona) return null;
  const { recinto_id, codigo } = h.zona;
  const recinto = plano.recintos.find((r) => r.id === recinto_id) ?? plano.recintos.find((r) => r.codigo === codigo);
  return recinto?.nivel ?? null;
}

/** Texto del nivel de servicio para la pantalla: "Vencido · venció ayer", "Por vencer · vence hoy" o "Vence en 6 días". */
export function etiquetaServicio(s: NivelServicio): string {
  if (s.vencido) return `Vencido · ${s.texto.toLowerCase()}`;
  if (s.porVencer) return `Por vencer · ${s.texto.toLowerCase()}`;
  return s.texto;
}
