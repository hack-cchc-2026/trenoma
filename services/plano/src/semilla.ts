import { readFileSync } from "node:fs";
import type { AlmacenPlanos } from "./app.ts";
import { generarPlano } from "./generador.ts";
import { leerPlanilla } from "./planilla.ts";

/** Una obra del seed (datos/seed.sql) y su planilla de recintos. */
export interface ObraSemilla {
  empresa_id: string;
  obra_id: string;
  /** Ruta desde la raíz del repo. */
  planilla: string;
}

/** Las obras ficticias de `datos/`. Si se cambia el seed, se cambia aquí. */
export const OBRAS_SEMILLA: ObraSemilla[] = [
  {
    empresa_id: "aaaaaaaa-0000-4000-8000-000000000001",
    obra_id: "aaaaaaaa-0000-4000-8000-000000000002",
    planilla: "datos/planilla-los-aromos.csv",
  },
  {
    empresa_id: "bbbbbbbb-0000-4000-8000-000000000001",
    obra_id: "bbbbbbbb-0000-4000-8000-000000000002",
    planilla: "datos/planilla-el-roble.csv",
  },
];

/**
 * Deja guardado el plano de cada obra del seed, para que `GET /api/plano` responda apenas parte el
 * servicio (el almacén es en memoria y se pierde al reiniciar). Una planilla que no está se salta.
 * Devuelve cuántos planos cargó.
 */
export async function cargarSemilla(almacen: AlmacenPlanos, raiz: URL, obras = OBRAS_SEMILLA): Promise<number> {
  let cargados = 0;
  for (const { empresa_id, obra_id, planilla } of obras) {
    // Un plano ya guardado (editado o pasado desde un CAD, 3.23) no se pisa con la planilla.
    if (await almacen.buscar(empresa_id, obra_id)) continue;
    let buf: Buffer;
    try {
      buf = readFileSync(new URL(planilla, raiz));
    } catch {
      console.warn(`Semilla: no está ${planilla}, se salta.`);
      continue;
    }
    const { plano } = generarPlano(leerPlanilla(new Uint8Array(buf)).filas, { empresa_id, obra_id });
    await almacen.guardar(plano);
    cargados++;
  }
  return cargados;
}
