/**
 * DWG → DXF con LibreDWG compilado a WebAssembly (@mlightcad/libredwg-web, GPL-3.0).
 * No necesita programas instalados en el sistema: corre igual en Windows, Linux y en el contenedor.
 *
 * LibreDWG lee bien los DWG de AutoCAD R13 a 2018 en adelante (AC1012 a AC1032; AutoCAD 2018 a 2026
 * siguen guardando AC1032). Los de R12 o antes se rechazan con un mensaje para guardarlos de nuevo.
 */
import { fileURLToPath } from "node:url";
import { ErrorCad } from "./dxf.ts";

export const VERSIONES_DWG: Record<string, string> = {
  AC1012: "AutoCAD R13",
  AC1014: "AutoCAD R14",
  AC1015: "AutoCAD 2000",
  AC1018: "AutoCAD 2004",
  AC1021: "AutoCAD 2007",
  AC1024: "AutoCAD 2010",
  AC1027: "AutoCAD 2013",
  AC1032: "AutoCAD 2018",
};

const ANTIGUAS = new Set(["AC1.2", "AC1.40", "AC1.50", "AC2.10", "AC1001", "AC1002", "AC1003", "AC1004", "AC1006", "AC1009"]);

/** Versión del DWG según sus primeros 6 bytes, por ejemplo "AC1032". null si no parece un DWG. */
export function versionDwg(bytes: Uint8Array): string | null {
  const cabeza = new TextDecoder("latin1").decode(bytes.subarray(0, 6));
  return /^AC[0-9.]{4}$/.test(cabeza) ? cabeza : null;
}

const NOMBRES: Record<string, string> = { ...VERSIONES_DWG, AC1009: "AutoCAD R12", AC1006: "AutoCAD R10" };

/** Nombre legible de la versión: "AutoCAD 2018 (AC1032)". */
export function nombreVersion(codigo: string | null): string | null {
  if (!codigo) return null;
  const nombre = NOMBRES[codigo];
  return nombre ? `${nombre} (${codigo})` : codigo;
}

/** Tope del DXF que sale de convertir un DWG (el DWG mismo ya viene topado en 15 MB). */
export const MAX_DXF_CONVERTIDO = 80 * 1024 * 1024;

type LibreDwg = { dwg_write_dxf(contenido: ArrayBuffer): Uint8Array | null };
let modulo: Promise<LibreDwg> | null = null;

/** Carga el WASM la primera vez que se sube un DWG (unos 10 MB): el resto del servicio no lo paga. */
function libreDwg(): Promise<LibreDwg> {
  modulo ??= (async () => {
    const url = import.meta.resolve("@mlightcad/libredwg-web");
    const { LibreDwg } = (await import(url)) as { LibreDwg: { create(ruta?: string): Promise<LibreDwg> } };
    return LibreDwg.create(fileURLToPath(new URL("../wasm/", url)));
  })();
  modulo.catch(() => {
    modulo = null;
  });
  return modulo;
}

/** Convierte un DWG a texto DXF. Lanza `ErrorCad` con un mensaje para la persona si no se puede. */
export async function dwgADxf(bytes: Uint8Array): Promise<{ dxf: Uint8Array; version: string }> {
  const version = versionDwg(bytes);
  if (!version) throw new ErrorCad("El archivo no es un DWG de AutoCAD: no empieza como uno.");
  if (ANTIGUAS.has(version)) {
    throw new ErrorCad("Es un DWG de AutoCAD R12 o anterior y no se puede leer. Ábrelo y guárdalo como DWG 2000 o más nuevo, o expórtalo a DXF.");
  }
  if (!VERSIONES_DWG[version]) {
    throw new ErrorCad(`No se reconoce esta versión de DWG (${version}). Guárdalo como DWG 2018 o más antiguo, o expórtalo a DXF.`);
  }
  const lib = await libreDwg();
  let dxf: Uint8Array | null;
  try {
    const copia = bytes.slice().buffer;
    dxf = lib.dwg_write_dxf(copia);
  } catch (e) {
    // Un archivo dañado puede dejar el WASM en mal estado: la próxima vez se carga de nuevo.
    modulo = null;
    throw new ErrorCad("No se pudo convertir el DWG: el archivo parece dañado. Prueba exportarlo a DXF desde tu programa de CAD.", [
      e instanceof Error ? e.message.slice(0, 200) : "",
    ]);
  }
  if (!dxf || dxf.length < 20) {
    throw new ErrorCad("No se pudo convertir el DWG: el archivo parece dañado. Prueba exportarlo a DXF desde tu programa de CAD.");
  }
  // El DWG viene comprimido: su DXF puede pesar varias veces más y leerlo pasaría la memoria del servicio.
  if (dxf.length > MAX_DXF_CONVERTIDO) {
    throw new ErrorCad("El plano es demasiado pesado para leerlo aquí. Expórtalo a DXF solo con las capas de planta (sin cortes ni elevaciones).");
  }
  return { dxf, version };
}
