/**
 * Recibe el archivo subido (.dwg o .dxf), revisa que sea lo que dice ser por su contenido y no solo
 * por el nombre, y lo deja como `DibujoCad`.
 */
import { randomUUID } from "node:crypto";
import { DibujoCad, LIMITE_CAD_BYTES, type FormatoCad, type PersonaRef } from "@trenoma/contracts";
import { dwgADxf, nombreVersion, versionDwg } from "./dwg.ts";
import { decodificarDxf, ErrorCad, leerDxf } from "./dxf.ts";

const DXF_BINARIO = "AutoCAD Binary DXF";

/** Qué formato es, mirando los bytes del principio. */
export function formatoCad(bytes: Uint8Array): FormatoCad | "dxf_binario" | null {
  if (versionDwg(bytes)) return "dwg";
  const cabeza = new TextDecoder("latin1").decode(bytes.subarray(0, 256));
  if (cabeza.startsWith(DXF_BINARIO)) return "dxf_binario";
  // DXF de texto: pares código/valor; el primero es "0 / SECTION" o un comentario "999".
  const limpio = cabeza.replace(/^\uFEFF/, "").trimStart();
  if (/^0\s*\r?\n\s*SECTION\b/.test(limpio) || /^999\s*\r?\n/.test(limpio)) return "dxf";
  return null;
}

/** Deja el nombre del archivo apto para mostrar: sin rutas ni caracteres de control. */
export function nombreArchivo(nombre: string): string {
  const base = nombre.split(/[\\/]/).pop() ?? "";
  const limpio = base.replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, 200);
  return limpio || "plano";
}

export interface DatosSubida {
  empresa_id: string;
  obra_id: string;
  nombre: string;
  subido_por: PersonaRef;
  ahora?: Date;
}

export async function leerArchivoCad(bytes: Uint8Array, datos: DatosSubida): Promise<DibujoCad> {
  if (bytes.length === 0) throw new ErrorCad("El archivo está vacío.");
  if (bytes.length > LIMITE_CAD_BYTES) throw new ErrorCad("El archivo supera los 15 MB. Borra las capas que no se usan (comando PURGE) o expórtalo sin imágenes.");
  const formato = formatoCad(bytes);
  if (formato === "dxf_binario") throw new ErrorCad("Es un DXF binario. Guárdalo como DXF de texto (ASCII) o sube el DWG.");
  if (!formato) throw new ErrorCad("El archivo no es un plano DWG ni DXF. Sube el .dwg de AutoCAD o expórtalo a .dxf.");

  let texto: string;
  let version: string | null;
  if (formato === "dwg") {
    const convertido = await dwgADxf(bytes);
    texto = decodificarDxf(convertido.dxf);
    version = nombreVersion(convertido.version);
  } else {
    texto = decodificarDxf(bytes);
    version = null;
  }
  const leido = leerDxf(texto);
  if (formato === "dxf" && leido.acadver) version = `DXF ${nombreVersion(leido.acadver)}`;

  return DibujoCad.parse({
    id: randomUUID(),
    empresa_id: datos.empresa_id,
    obra_id: datos.obra_id,
    nombre: nombreArchivo(datos.nombre),
    formato,
    version,
    unidades: leido.unidades,
    en_metros: leido.en_metros,
    ancho: leido.ancho,
    largo: leido.largo,
    capas: leido.capas,
    entidades: leido.entidades,
    avisos: leido.avisos,
    subido_por: datos.subido_por,
    subido_en: (datos.ahora ?? new Date()).toISOString(),
  });
}
