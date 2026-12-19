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

/** Modo de ejemplo: la plantilla vive en memoria y se pierde al reiniciar el servidor. */
export const memoriaPlantilla = ((globalThis as { __plantillaEjemplo?: { cuadrillas: CuadrillaMemoria[]; trabajadores: TrabajadorMemoria[] } })
  .__plantillaEjemplo ??= {
  cuadrillas: ejemplos.cuadrillas.map(({ id, empresa_id, obra_id, nombre, especialidad }) => ({ id, empresa_id, obra_id, nombre, especialidad })),
  trabajadores: ejemplos.cuadrillas.flatMap((c) =>
    c.trabajadores.map((t) => ({ id: t.id, empresa_id: c.empresa_id, cuadrilla_id: c.id, nombre: t.nombre, disponible: t.disponible })),
  ),
});
