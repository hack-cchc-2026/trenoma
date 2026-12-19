import type { Prioridad } from "@trenoma/contracts";

/** Un encargo en la fila de una persona. */
export interface EnFila {
  id: string;
  codigo: string;
  tipo_encargo: "proteger" | "reparar";
  tipo: string;
  prioridad: Prioridad;
  estado: "en_fila" | "enviado" | "aceptado";
  lugar: string | null;
  nivel: number | null;
  vence_en: Date;
  creado_en: Date;
  /** Ya lo había empezado y algo rojo lo interrumpió. */
  empezado: boolean;
  avisado: boolean;
}

const COLOR: Record<Prioridad, number> = { rojo: 0, amarillo: 1, verde: 2 };
const enCurso = (e: EnFila) => e.estado !== "en_fila";
const dia = (d: Date) => Math.floor(d.getTime() / 86_400_000);

/**
 * El orden en que una persona hace sus trabajos: proteger, después lo rojo, después lo que ya empezó, y el resto
 * por color, plazo y cercanía. Solo algo rojo interrumpe lo que está haciendo.
 */
export function ordenar(fila: readonly EnFila[]): EnFila[] {
  const actual = fila.find((e) => e.estado === "aceptado") ?? fila.find((e) => e.estado === "enviado");
  const grupo = (e: EnFila) => (e.tipo_encargo === "proteger" ? 0 : e.prioridad === "rojo" ? 1 : enCurso(e) || e.empezado ? 2 : 3);
  const clave = (e: EnFila) => [
    grupo(e),
    enCurso(e) ? 0 : e.empezado ? 1 : 2,
    COLOR[e.prioridad],
    dia(e.vence_en),
    actual && actual.nivel !== null && e.nivel === actual.nivel ? 0 : 1,
    e.creado_en.getTime(),
  ];
  return [...fila].sort((a, b) => {
    const [x, y] = [clave(a), clave(b)];
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i]! - y[i]!;
    return a.codigo.localeCompare(b.codigo);
  });
}
