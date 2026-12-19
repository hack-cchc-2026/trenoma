import "server-only";
import * as ejemplos from "@trenoma/contracts/ejemplos";
import type { CuadrillaFila, TrabajadorFila } from "./reglas";

export interface CuadrillaMemoria extends CuadrillaFila {
  empresa_id: string;
  obra_id: string;
}

export interface TrabajadorMemoria extends TrabajadorFila {
  empresa_id: string;
}

/** Ficha de ejemplo (datos ficticios). */
const FICHA: Record<string, Pick<TrabajadorFila, "rut" | "cargo" | "telefono" | "fecha_ingreso">> = {
  "tra-reyes": { rut: "11.111.111-1", cargo: "Maestro de obra gruesa", telefono: "+56 9 1111 2222", fecha_ingreso: "2026-03-02" },
  "tra-vega": { rut: "22.222.222-2", cargo: "Maestro eléctrico", telefono: "+56 9 3333 4444", fecha_ingreso: "2026-05-11" },
};
const SIN_FICHA = { rut: null, cargo: null, telefono: null, fecha_ingreso: null };

/** Modo de ejemplo: la plantilla vive en memoria y se pierde al reiniciar el servidor. */
export const memoriaPlantilla = ((globalThis as { __plantillaEjemplo?: { cuadrillas: CuadrillaMemoria[]; trabajadores: TrabajadorMemoria[] } })
  .__plantillaEjemplo ??= {
  cuadrillas: ejemplos.cuadrillas.map(({ id, empresa_id, obra_id, nombre, especialidad }) => ({ id, empresa_id, obra_id, nombre, especialidad })),
  trabajadores: ejemplos.cuadrillas.flatMap((c) =>
    c.trabajadores.map((t): TrabajadorMemoria => ({ id: t.id, empresa_id: c.empresa_id, cuadrilla_id: c.id, nombre: t.nombre, disponible: t.disponible, ...(FICHA[t.id] ?? SIN_FICHA) })),
  ),
});
