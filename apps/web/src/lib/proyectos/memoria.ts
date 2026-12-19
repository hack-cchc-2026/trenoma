import "server-only";
import type { Proyecto } from "@trenoma/contracts";
import * as ejemplos from "@trenoma/contracts/ejemplos";

import type { ObraFila } from "./cartera.ts";

export type { ObraFila };

/** Modo de ejemplo: proyectos y construcciones viven en memoria y se pierden al reiniciar. */
export const memoriaProyectos = ((globalThis as { __proyectosEjemplo?: { proyectos: Proyecto[]; obras: ObraFila[] } })
  .__proyectosEjemplo ??= {
  proyectos: [...ejemplos.proyectos],
  obras: ejemplos.obras.map(({ id, nombre, proyecto_id }) => ({ id, nombre, proyecto_id: proyecto_id ?? null })),
});
