/**
 * Dónde quedan los planos CAD subidos, siempre por empresa y obra: lo de una empresa nunca se lista
 * ni se lee con el token de otra, aunque alguien adivine el id.
 *
 * - En memoria (por defecto): se pierde al reiniciar el servicio.
 * - En carpeta (`CAD_DIRECTORIO`): un JSON por plano en `<carpeta>/<empresa>/<obra>/<id>.json`.
 */
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DibujoCad, ResumenDibujoCad } from "@trenoma/contracts";

/** Planos por obra. Un tope para que la memoria del servicio no se llene. */
export const MAX_DIBUJOS_POR_OBRA = 20;

export interface AlmacenDibujos {
  guardar(dibujo: DibujoCad): Promise<void>;
  listar(empresa_id: string, obra_id: string): Promise<ResumenDibujoCad[]>;
  buscar(empresa_id: string, obra_id: string, id: string): Promise<DibujoCad | null>;
  borrar(empresa_id: string, obra_id: string, id: string): Promise<ResumenDibujoCad | null>;
}

export function resumen(d: DibujoCad): ResumenDibujoCad {
  return ResumenDibujoCad.parse({ ...d, capas: d.capas.map((c) => c.nombre) });
}

const masNuevoPrimero = (a: ResumenDibujoCad, b: ResumenDibujoCad) => b.subido_en.localeCompare(a.subido_en);

export function dibujosEnMemoria(): AlmacenDibujos {
  const obras = new Map<string, Map<string, DibujoCad>>();
  const clave = (empresa: string, obra: string) => JSON.stringify([empresa, obra]);
  return {
    async guardar(d) {
      const k = clave(d.empresa_id, d.obra_id);
      const m = obras.get(k) ?? new Map<string, DibujoCad>();
      m.set(d.id, d);
      obras.set(k, m);
    },
    async listar(empresa_id, obra_id) {
      return [...(obras.get(clave(empresa_id, obra_id))?.values() ?? [])].map(resumen).sort(masNuevoPrimero);
    },
    async buscar(empresa_id, obra_id, id) {
      return obras.get(clave(empresa_id, obra_id))?.get(id) ?? null;
    },
    async borrar(empresa_id, obra_id, id) {
      const m = obras.get(clave(empresa_id, obra_id));
      const d = m?.get(id);
      if (!m || !d) return null;
      m.delete(id);
      return resumen(d);
    },
  };
}

/** Solo letras, números, guion y guion bajo: así ningún id sale de la carpeta. */
export const ID_SEGURO = /^[A-Za-z0-9_-]{1,100}$/;

export function dibujosEnCarpeta(raiz: string): AlmacenDibujos {
  const carpeta = (empresa: string, obra: string) => {
    if (!ID_SEGURO.test(empresa) || !ID_SEGURO.test(obra)) throw new Error("Id de empresa u obra no válido para una carpeta.");
    return join(raiz, empresa, obra);
  };
  const archivo = (empresa: string, obra: string, id: string) => {
    if (!ID_SEGURO.test(id)) return null;
    return join(carpeta(empresa, obra), `${id}.json`);
  };
  const leer = async (ruta: string) => {
    try {
      const d = DibujoCad.safeParse(JSON.parse(await readFile(ruta, "utf8")));
      return d.success ? d.data : null;
    } catch {
      return null;
    }
  };
  return {
    async guardar(d) {
      const dir = carpeta(d.empresa_id, d.obra_id);
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, `${d.id}.json`), JSON.stringify(d));
    },
    async listar(empresa_id, obra_id) {
      let nombres: string[];
      try {
        nombres = await readdir(carpeta(empresa_id, obra_id));
      } catch {
        return [];
      }
      const dibujos = await Promise.all(nombres.filter((n) => n.endsWith(".json")).map((n) => leer(join(carpeta(empresa_id, obra_id), n))));
      return dibujos
        .filter((d): d is DibujoCad => d !== null && d.empresa_id === empresa_id && d.obra_id === obra_id)
        .map(resumen)
        .sort(masNuevoPrimero);
    },
    async buscar(empresa_id, obra_id, id) {
      const ruta = archivo(empresa_id, obra_id, id);
      const d = ruta ? await leer(ruta) : null;
      return d && d.empresa_id === empresa_id && d.obra_id === obra_id ? d : null;
    },
    async borrar(empresa_id, obra_id, id) {
      const ruta = archivo(empresa_id, obra_id, id);
      const d = ruta ? await leer(ruta) : null;
      if (!ruta || !d || d.empresa_id !== empresa_id || d.obra_id !== obra_id) return null;
      await rm(ruta, { force: true });
      return resumen(d);
    },
  };
}
