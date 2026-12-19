import type { Prioridad, Proyecto } from "@trenoma/contracts";

/** Construcción tal como la ve la persona (fila de `obra`). */
export interface ObraFila {
  id: string;
  nombre: string;
  proyecto_id: string | null;
}

export type Abiertos = Record<Prioridad, number>;

export interface ConstruccionVista extends ObraFila {
  abiertos: Abiertos;
}

export interface ProyectoVista extends Proyecto {
  construcciones: ConstruccionVista[];
}

export interface Cartera {
  proyectos: ProyectoVista[];
  /** Obras de antes de los proyectos que todavía no tienen uno. */
  sueltas: ConstruccionVista[];
  error: string | null;
}

/** Un hallazgo sigue abierto mientras no se rechaza ni se cierra. */
export const ABIERTO = ["propuesto", "aprobado", "modificado"] as const;
const cero = (): Abiertos => ({ rojo: 0, amarillo: 0, verde: 0 });

export function armar(proyectos: Proyecto[], obras: ObraFila[], hallazgos: { obra_id: string; prioridad: Prioridad }[]): Cartera {
  const conteo = new Map<string, Abiertos>();
  for (const h of hallazgos) {
    const c = conteo.get(h.obra_id) ?? cero();
    c[h.prioridad] += 1;
    conteo.set(h.obra_id, c);
  }
  const vista = (o: ObraFila): ConstruccionVista => ({ ...o, abiertos: conteo.get(o.id) ?? cero() });
  const ids = new Set(proyectos.map((p) => p.id));
  return {
    proyectos: proyectos.map((p) => ({ ...p, construcciones: obras.filter((o) => o.proyecto_id === p.id).map(vista) })),
    sueltas: obras.filter((o) => !o.proyecto_id || !ids.has(o.proyecto_id)).map(vista),
    error: null,
  };
}

