/**
 * Indicadores de la obra (tarea 3.6), sin React ni Next: hallazgos por color, por zona, tiempo de cierre
 * y cumplimiento del nivel de servicio. Se calculan sobre el `Hallazgo` del contrato que entrega
 * `GET /api/hallazgos`, con la misma regla de plazos que la base (`vence_en` y `servicio` de
 * `hallazgo_contrato`, migración 0006) y que la lista del día (`src/lib/plano/semaforo.ts`).
 */
import type { Hallazgo, Prioridad } from "@trenoma/contracts";
import { nivelDeServicio, venceEn } from "../plano/semaforo.ts";

export const PRIORIDADES: readonly Prioridad[] = ["rojo", "amarillo", "verde"];

/** Igual que la columna `servicio` de `hallazgo_contrato`. Un rechazado no tiene (null). */
export type Servicio = "a_tiempo" | "por_vencer" | "vencido" | "cumplido" | "atrasado";
export const SERVICIOS: readonly Servicio[] = ["vencido", "por_vencer", "a_tiempo", "atrasado", "cumplido"];

const HORA = 3_600_000;

/** Mismo caso que `app.servicio` de la base (0006). */
export function servicioDe(h: Pick<Hallazgo, "prioridad" | "estado" | "creado_en" | "cerrado_en">, ahora: Date = new Date()): Servicio | null {
  if (h.estado === "rechazado") return null;
  if (h.estado === "cerrado") {
    // Sin fecha de cierre no se puede saber: se cuenta como atrasado para no inflar el cumplimiento.
    if (!h.cerrado_en) return "atrasado";
    return Date.parse(h.cerrado_en) <= venceEn(h).getTime() ? "cumplido" : "atrasado";
  }
  const s = nivelDeServicio(h, ahora);
  if (s.vencido) return "vencido";
  return s.porVencer ? "por_vencer" : "a_tiempo";
}

const ABIERTO = new Set<Hallazgo["estado"]>(["propuesto", "aprobado", "modificado"]);

export type Cuenta = Record<Prioridad, number>;
const cuentaVacia = (): Cuenta => ({ rojo: 0, amarillo: 0, verde: 0 });

// ─── Por color ──────────────────────────────────────────────────────────────

export interface PorColor {
  prioridad: Prioridad;
  abiertos: number;
  /** De los abiertos, cuántos esperan la decisión de la jefa (propuestos). */
  porAprobar: number;
  vencidos: number;
  cerrados: number;
  rechazados: number;
}

// ─── Por zona ───────────────────────────────────────────────────────────────

export interface ZonaIndicador {
  /** `rec:<código>` o `sin-zona`. */
  clave: string;
  /** null: el agente no lo pudo ubicar en el plano. */
  nivel: number | null;
  codigo: string | null;
  nombre: string;
  /** Abiertos por color. */
  abiertos: Cuenta;
  totalAbiertos: number;
  vencidos: number;
  cerrados: number;
  /** Todos menos los rechazados. */
  total: number;
}

export interface PisoIndicador {
  nivel: number | null;
  abiertos: Cuenta;
  totalAbiertos: number;
  vencidos: number;
  total: number;
  /** Recintos con algún hallazgo. */
  recintos: number;
}

/**
 * Más problemáticos primero: más vencidos abiertos, luego más rojos abiertos, más abiertos en total
 * y más hallazgos en la historia. Los empates van por piso y código, para que el orden no salte.
 */
function masProblematico<T extends { vencidos: number; abiertos: Cuenta; totalAbiertos: number; total: number; nivel: number | null }>(
  a: T & { codigo?: string | null },
  b: T & { codigo?: string | null },
): number {
  return (
    b.vencidos - a.vencidos ||
    b.abiertos.rojo - a.abiertos.rojo ||
    b.totalAbiertos - a.totalAbiertos ||
    b.total - a.total ||
    (a.nivel ?? Number.MAX_SAFE_INTEGER) - (b.nivel ?? Number.MAX_SAFE_INTEGER) ||
    (a.codigo ?? "").localeCompare(b.codigo ?? "")
  );
}

// ─── Tiempo de cierre ───────────────────────────────────────────────────────

export interface CierrePorColor {
  prioridad: Prioridad;
  cerrados: number;
  /** Desde el reporte hasta el cierre. null si no hay cerrados de ese color. */
  promedioHoras: number | null;
  medianaHoras: number | null;
  /** Plazo del nivel de servicio: rojo hasta el fin del día del reporte, amarillo 7 días, verde 30. */
  plazo: string;
  /** Mediana de la parte del plazo que se usó (0,5 = se cerró a la mitad del plazo). */
  usoMedianoPlazo: number | null;
  aTiempo: number;
  atrasados: number;
}

const PLAZO: Record<Prioridad, string> = { rojo: "el mismo día", amarillo: "7 días", verde: "30 días" };

export function mediana(valores: number[]): number | null {
  if (valores.length === 0) return null;
  const orden = [...valores].sort((a, b) => a - b);
  const medio = Math.floor(orden.length / 2);
  return orden.length % 2 ? orden[medio]! : (orden[medio - 1]! + orden[medio]!) / 2;
}

const promedio = (valores: number[]): number | null => (valores.length ? valores.reduce((s, v) => s + v, 0) / valores.length : null);

// ─── Cumplimiento ───────────────────────────────────────────────────────────

export interface Cumplimiento {
  porServicio: Record<Servicio, number>;
  porColor: Record<Prioridad, Record<Servicio, number>>;
  /** Cerrados dentro del plazo sobre todos los cerrados. null sin cerrados. */
  cumplidoPct: number | null;
  /** Abiertos que todavía están en plazo (a tiempo + por vencer) sobre los abiertos. null sin abiertos. */
  enPlazoPct: number | null;
}

const servicioVacio = (): Record<Servicio, number> => ({ a_tiempo: 0, por_vencer: 0, vencido: 0, cumplido: 0, atrasado: 0 });

// ─── Todo junto ─────────────────────────────────────────────────────────────

export interface Indicadores {
  total: number;
  abiertos: number;
  porAprobar: number;
  vencidos: number;
  cerrados: number;
  rechazados: number;
  porColor: PorColor[];
  pisos: PisoIndicador[];
  zonas: ZonaIndicador[];
  cierre: CierrePorColor[];
  /** Todos los colores juntos. */
  cierreGeneral: { cerrados: number; promedioHoras: number | null; medianaHoras: number | null };
  cumplimiento: Cumplimiento;
}

export function calcularIndicadores(hallazgos: readonly Hallazgo[], ahora: Date = new Date()): Indicadores {
  const porColor = new Map<Prioridad, PorColor>(
    PRIORIDADES.map((p) => [p, { prioridad: p, abiertos: 0, porAprobar: 0, vencidos: 0, cerrados: 0, rechazados: 0 }]),
  );
  const zonas = new Map<string, ZonaIndicador>();
  const pisos = new Map<number | null, PisoIndicador & { codigos: Set<string> }>();
  const horasCierre = new Map<Prioridad, number[]>(PRIORIDADES.map((p) => [p, []]));
  const usoPlazo = new Map<Prioridad, number[]>(PRIORIDADES.map((p) => [p, []]));
  const cumplimiento: Cumplimiento = {
    porServicio: servicioVacio(),
    porColor: { rojo: servicioVacio(), amarillo: servicioVacio(), verde: servicioVacio() },
    cumplidoPct: null,
    enPlazoPct: null,
  };

  for (const h of hallazgos) {
    const color = porColor.get(h.prioridad)!;
    const servicio = servicioDe(h, ahora);
    if (h.estado === "rechazado") {
      color.rechazados++;
      continue;
    }
    const abierto = ABIERTO.has(h.estado);
    const vencido = servicio === "vencido";
    if (servicio) {
      cumplimiento.porServicio[servicio]++;
      cumplimiento.porColor[h.prioridad][servicio]++;
    }
    if (abierto) {
      color.abiertos++;
      if (h.estado === "propuesto") color.porAprobar++;
      if (vencido) color.vencidos++;
    } else {
      color.cerrados++;
      if (h.cerrado_en) {
        const desde = Date.parse(h.creado_en);
        const horas = Math.max(0, (Date.parse(h.cerrado_en) - desde) / HORA);
        horasCierre.get(h.prioridad)!.push(horas);
        const plazoHoras = (venceEn(h).getTime() - desde) / HORA;
        if (plazoHoras > 0) usoPlazo.get(h.prioridad)!.push(horas / plazoHoras);
      }
    }

    const clave = h.zona ? `rec:${h.zona.codigo}` : "sin-zona";
    let zona = zonas.get(clave);
    if (!zona) {
      zona = {
        clave,
        nivel: h.zona?.nivel ?? null,
        codigo: h.zona?.codigo ?? null,
        nombre: h.zona?.nombre ?? "Sin ubicar en el plano",
        abiertos: cuentaVacia(),
        totalAbiertos: 0,
        vencidos: 0,
        cerrados: 0,
        total: 0,
      };
      zonas.set(clave, zona);
    }
    const nivel = h.zona?.nivel ?? null;
    let piso = pisos.get(nivel);
    if (!piso) {
      piso = { nivel, abiertos: cuentaVacia(), totalAbiertos: 0, vencidos: 0, total: 0, recintos: 0, codigos: new Set() };
      pisos.set(nivel, piso);
    }
    for (const g of [zona, piso]) {
      g.total++;
      if (abierto) {
        g.abiertos[h.prioridad]++;
        g.totalAbiertos++;
      }
      if (vencido) g.vencidos++;
    }
    if (!abierto) zona.cerrados++;
    if (h.zona) piso.codigos.add(h.zona.codigo);
  }

  const cierre: CierrePorColor[] = PRIORIDADES.map((p) => {
    const horas = horasCierre.get(p)!;
    const s = cumplimiento.porColor[p];
    return {
      prioridad: p,
      cerrados: porColor.get(p)!.cerrados,
      promedioHoras: promedio(horas),
      medianaHoras: mediana(horas),
      plazo: PLAZO[p],
      usoMedianoPlazo: mediana(usoPlazo.get(p)!),
      aTiempo: s.cumplido,
      atrasados: s.atrasado,
    };
  });
  const todas = [...horasCierre.values()].flat();

  const s = cumplimiento.porServicio;
  const cerradosConServicio = s.cumplido + s.atrasado;
  const abiertosConServicio = s.a_tiempo + s.por_vencer + s.vencido;
  cumplimiento.cumplidoPct = cerradosConServicio ? s.cumplido / cerradosConServicio : null;
  cumplimiento.enPlazoPct = abiertosConServicio ? (s.a_tiempo + s.por_vencer) / abiertosConServicio : null;

  const colores = [...porColor.values()];
  const suma = (campo: keyof Omit<PorColor, "prioridad">) => colores.reduce((t, c) => t + c[campo], 0);

  return {
    total: hallazgos.length,
    abiertos: suma("abiertos"),
    porAprobar: suma("porAprobar"),
    vencidos: suma("vencidos"),
    cerrados: suma("cerrados"),
    rechazados: suma("rechazados"),
    porColor: colores,
    pisos: [...pisos.values()]
      .map(({ codigos, ...p }) => ({ ...p, recintos: codigos.size }))
      // Por número de piso, de abajo hacia arriba; lo que no se pudo ubicar al final.
      .sort((a, b) => (a.nivel ?? Number.MAX_SAFE_INTEGER) - (b.nivel ?? Number.MAX_SAFE_INTEGER)),
    zonas: [...zonas.values()].sort(masProblematico),
    cierre,
    cierreGeneral: { cerrados: todas.length, promedioHoras: promedio(todas), medianaHoras: mediana(todas) },
    cumplimiento,
  };
}

// ─── Textos ─────────────────────────────────────────────────────────────────

const numero = (n: number, decimales: number) =>
  new Intl.NumberFormat("es-CL", { maximumFractionDigits: decimales, minimumFractionDigits: 0 }).format(n);

/** Duración corta para la pantalla: "40 min", "5 h", "3,5 días". */
export function duracion(horas: number | null): string {
  if (horas === null) return "—";
  if (horas < 1) return `${Math.max(1, Math.round(horas * 60))} min`;
  if (horas < 24) return `${numero(horas, horas < 10 ? 1 : 0)} h`;
  const dias = horas / 24;
  return `${numero(dias, dias < 10 ? 1 : 0)} ${dias === 1 ? "día" : "días"}`;
}

/** "75 %", o "—" si no hay con qué calcular. */
export function porcentaje(fraccion: number | null): string {
  return fraccion === null ? "—" : `${Math.round(fraccion * 100)} %`;
}

/** "Piso 3", o "Sin ubicar" si el agente no supo el piso. */
export function nombrePiso(nivel: number | null): string {
  if (nivel === null) return "Sin ubicar";
  if (nivel < 0) return `Subterráneo ${-nivel}`;
  return `Piso ${nivel}`;
}

export const ETIQUETA_SERVICIO: Record<Servicio, string> = {
  a_tiempo: "A tiempo",
  por_vencer: "Por vencer",
  vencido: "Vencido",
  cumplido: "Cumplido",
  atrasado: "Atrasado",
};

export const AYUDA_SERVICIO: Record<Servicio, string> = {
  a_tiempo: "Abierto y con tiempo",
  por_vencer: "Abierto, le quedan menos de 2 h (rojo) o de 1 día",
  vencido: "Abierto y pasó el plazo",
  cumplido: "Cerrado dentro del plazo",
  atrasado: "Cerrado fuera del plazo",
};
