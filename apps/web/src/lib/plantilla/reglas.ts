import { Especialidad, type Rol } from "@trenoma/contracts";
import { z } from "zod";

/**
 * Plantilla de trabajadores de la obra (sección DB). Usa las tablas `cuadrilla` y `trabajador` de 0001:
 * cada trabajador está en una cuadrilla, y cada cuadrilla es de una obra. Los permisos los pone la base (RLS):
 * todos los de la empresa leen; editan la jefa de obra y oficina técnica.
 */

export const EDITAN_PLANTILLA: readonly Rol[] = ["jefa_obra", "oficina_tecnica"];

export const ESPECIALIDAD: Record<Especialidad, string> = {
  obra_gruesa: "Obra gruesa",
  terminaciones: "Terminaciones",
  electrica: "Eléctrica",
  sanitaria: "Sanitaria",
  clima: "Clima",
  seguridad: "Seguridad",
};

const nombre = (que: string) =>
  z.string().trim().min(2, `Escribe ${que}.`).max(80, `${que[0]!.toUpperCase()}${que.slice(1)} puede tener hasta 80 letras.`);

export const EntradaCuadrilla = z.strictObject({
  nombre: nombre("el nombre de la cuadrilla"),
  especialidad: Especialidad,
});
export type EntradaCuadrilla = z.infer<typeof EntradaCuadrilla>;

export const EntradaTrabajador = z.strictObject({
  nombre: nombre("el nombre del trabajador"),
  cuadrilla_id: z.string().min(1, "Elige una cuadrilla."),
  disponible: z.boolean(),
});
export type EntradaTrabajador = z.infer<typeof EntradaTrabajador>;

export interface CuadrillaFila {
  id: string;
  nombre: string;
  especialidad: Especialidad;
}

export interface TrabajadorFila {
  id: string;
  nombre: string;
  cuadrilla_id: string;
  disponible: boolean;
}

export interface CuadrillaVista extends CuadrillaFila {
  trabajadores: TrabajadorFila[];
}

export interface Plantilla {
  cuadrillas: CuadrillaVista[];
  total: number;
  disponibles: number;
  error?: string;
}

const porNombre = (a: { nombre: string }, b: { nombre: string }) => a.nombre.localeCompare(b.nombre, "es", { numeric: true });

/** Junta cada cuadrilla con sus trabajadores, por nombre. Un trabajador de otra cuadrilla no entra. */
export function armarPlantilla(cuadrillas: CuadrillaFila[], trabajadores: TrabajadorFila[]): Plantilla {
  const vistas = [...cuadrillas].sort(porNombre).map((c) => ({
    ...c,
    trabajadores: trabajadores.filter((t) => t.cuadrilla_id === c.id).sort(porNombre),
  }));
  const todos = vistas.flatMap((c) => c.trabajadores);
  return { cuadrillas: vistas, total: todos.length, disponibles: todos.filter((t) => t.disponible).length };
}

const sinTildes = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/**
 * Busca por nombre de trabajador, de cuadrilla o especialidad. Si el texto calza con la cuadrilla se ven
 * todos sus trabajadores. Con `soloDisponibles` se esconden los que no están disponibles.
 * Las cuadrillas que quedan sin nadie se esconden solo si hay algo que filtrar.
 */
export function filtrarPlantilla(plantilla: Plantilla, texto: string, soloDisponibles: boolean): CuadrillaVista[] {
  const buscado = sinTildes(texto.trim());
  if (!buscado && !soloDisponibles) return plantilla.cuadrillas;
  return plantilla.cuadrillas
    .map((c) => {
      const calzaCuadrilla = !buscado || sinTildes(`${c.nombre} ${ESPECIALIDAD[c.especialidad]}`).includes(buscado);
      const trabajadores = c.trabajadores.filter(
        (t) => (!soloDisponibles || t.disponible) && (calzaCuadrilla || sinTildes(t.nombre).includes(buscado)),
      );
      return { ...c, trabajadores, calzaCuadrilla };
    })
    .filter((c) => c.trabajadores.length > 0 || (buscado !== "" && c.calzaCuadrilla && !soloDisponibles))
    .map(({ calzaCuadrilla: _, ...c }) => c);
}

/** Mensaje para la persona según el código de error de Postgres que devuelve Supabase. */
export function explicarErrorPlantilla(codigo: string | undefined, que: "trabajador" | "cuadrilla"): string | null {
  if (codigo === "42501") return "Tu rol no puede cambiar la plantilla. Lo hacen la jefa de obra u oficina técnica.";
  if (codigo === "23503")
    return que === "trabajador"
      ? "Este trabajador tiene hallazgos asignados en su cuadrilla. Márcalo como no disponible en vez de borrarlo o moverlo."
      : "Esta cuadrilla tiene trabajadores o hallazgos asignados. Mueve o borra a sus trabajadores primero.";
  if (codigo === "23505") return que === "trabajador" ? "Ese trabajador ya existe." : "Ya hay una cuadrilla con ese nombre.";
  if (codigo === "23514") return "Revisa los datos: falta el nombre.";
  return null;
}
