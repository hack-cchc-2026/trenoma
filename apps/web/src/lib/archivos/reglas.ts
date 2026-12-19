import type { Rol } from "@trenoma/contracts";
import { z } from "zod";

/**
 * Archivos de la empresa (sección DB). Las reglas de quién ve qué están en la base (0009_archivos.sql):
 * jefa de obra, administrador de contrato y quien administra las cuentas ven todo; el resto, lo que subió
 * y lo que le compartieron. Aquí van las mismas reglas para la pantalla y el modo de ejemplo.
 */

/** Tope por archivo. El bucket `archivos` corta en lo mismo. */
export const LIMITE_ARCHIVO = 25 * 1024 * 1024;

export const ROLES_VEN_TODO: readonly Rol[] = ["jefa_obra", "administrador_contrato"];

export const veTodo = (rol: Rol, administra: boolean) => administra || ROLES_VEN_TODO.includes(rol);

export const CARPETA_INICIAL = "General";

const texto = (max: number, falta: string) => z.string().trim().min(1, falta).max(max, `Puede tener hasta ${max} letras.`);

/** Datos que se pueden cambiar después de subir. */
export const DatosArchivo = z.strictObject({
  nombre: texto(200, "Escribe el nombre del archivo."),
  carpeta: texto(60, "Escribe la carpeta.").default(CARPETA_INICIAL),
  obra_id: z.string().min(1).nullable(),
  trabajador_id: z.string().min(1).nullable(),
});
export type DatosArchivo = z.infer<typeof DatosArchivo>;

/** Lo que manda el navegador antes de subir un archivo. */
export const EntradaArchivo = DatosArchivo.extend({
  tipo: z.string().max(150).default(""),
  peso: z
    .int()
    .min(0)
    .max(LIMITE_ARCHIVO, "El archivo pesa más de 25 MB. Comprímelo o divídelo antes de subirlo."),
});
export type EntradaArchivo = z.infer<typeof EntradaArchivo>;

/**
 * Nombre para la ruta en Storage: sin tildes ni signos raros (Storage los rechaza), con su extensión.
 * El nombre que ve la persona se guarda aparte, tal cual.
 */
export function nombreSeguro(nombre: string): string {
  const limpio = nombre
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "");
  if (!limpio) return "archivo";
  if (limpio.length <= 100) return limpio;
  const punto = limpio.lastIndexOf(".");
  const ext = punto > 0 && limpio.length - punto <= 10 ? limpio.slice(punto) : "";
  return limpio.slice(0, 100 - ext.length) + ext;
}

export const extension = (nombre: string) => {
  const punto = nombre.lastIndexOf(".");
  return punto > 0 ? nombre.slice(punto + 1).toLowerCase() : "";
};

const TIPOS: [RegExp, string][] = [
  [/^(pdf)$/, "PDF"],
  [/^(jpe?g|png|webp|gif|heic|heif|bmp|tiff?)$/, "Imagen"],
  [/^(xlsx?|xlsm|ods|csv)$/, "Planilla"],
  [/^(docx?|odt|rtf)$/, "Documento"],
  [/^(pptx?|odp|key)$/, "Presentación"],
  [/^(dwg|dxf)$/, "Plano CAD"],
  [/^(ifc|ifczip|rvt|nwd|skp)$/, "Modelo BIM"],
  [/^(zip|rar|7z|tar|gz)$/, "Comprimido"],
  [/^(txt|md)$/, "Texto"],
  [/^(mp4|mov|avi|mkv|webm)$/, "Video"],
  [/^(mp3|m4a|wav|ogg|opus)$/, "Audio"],
];

/** Tipo en palabras de obra, por la extensión y si no, por el tipo MIME. */
export function tipoLegible(nombre: string, mime = ""): string {
  const ext = extension(nombre);
  for (const [patron, etiqueta] of TIPOS) if (patron.test(ext)) return etiqueta;
  if (mime.startsWith("image/")) return "Imagen";
  if (mime === "application/pdf") return "PDF";
  if (mime.startsWith("video/")) return "Video";
  if (mime.startsWith("audio/")) return "Audio";
  if (mime.startsWith("text/")) return "Texto";
  return "Archivo";
}

const numero = (n: number, decimales: number) =>
  n.toLocaleString("es-CL", { minimumFractionDigits: decimales, maximumFractionDigits: decimales });

/** "820 KB", "1,4 MB". null si no se sabe (planos CAD). */
export function pesoLegible(bytes: number | null): string {
  if (bytes === null) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${numero(Math.round(bytes / 1024), 0)} KB`;
  const mb = bytes / (1024 * 1024);
  return `${numero(mb, mb < 10 ? 1 : 0)} MB`;
}

export type OrigenArchivo = "subido" | "foto" | "cad";

export const ORIGEN: Record<OrigenArchivo, string> = {
  subido: "Subido",
  foto: "Foto de hallazgo",
  cad: "Plano CAD",
};

export interface Ref {
  id: string;
  nombre: string;
}

export interface ArchivoVista {
  /** Para `subido`, el id de la fila; para foto y CAD, uno armado con su origen. */
  id: string;
  origen: OrigenArchivo;
  nombre: string;
  tipo: string;
  peso: number | null;
  carpeta: string;
  obra: Ref | null;
  subido_por: Ref | null;
  creado_en: string;
  trabajador: Ref | null;
  compartido_con: Ref[];
  /** Puede renombrar, mover, compartir y borrar (solo archivos subidos). */
  puede_editar: boolean;
  /** Página donde se ve (visor CAD, hallazgo). */
  enlace: string | null;
}

export interface Filtro {
  texto: string;
  origen: OrigenArchivo | "todos";
  carpeta: string | "todas";
  obra: string | "todas" | "empresa";
  /** Documentos de un trabajador de la plantilla. */
  trabajador: string | "todos";
}

export const SIN_FILTRO: Filtro = { texto: "", origen: "todos", carpeta: "todas", obra: "todas", trabajador: "todos" };

const sinTildes = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Lo más nuevo primero. La búsqueda mira nombre, tipo, carpeta, quién lo subió, obra y trabajador. */
export function filtrarArchivos(lista: ArchivoVista[], f: Filtro): ArchivoVista[] {
  const buscado = sinTildes(f.texto.trim());
  return lista
    .filter((a) => f.origen === "todos" || a.origen === f.origen)
    .filter((a) => f.carpeta === "todas" || a.carpeta === f.carpeta)
    .filter((a) => f.trabajador === "todos" || a.trabajador?.id === f.trabajador)
    .filter((a) => f.obra === "todas" || (f.obra === "empresa" ? a.obra === null : a.obra?.id === f.obra))
    .filter(
      (a) =>
        !buscado ||
        sinTildes([a.nombre, a.tipo, a.carpeta, a.subido_por?.nombre, a.obra?.nombre, a.trabajador?.nombre].filter(Boolean).join(" ")).includes(buscado),
    )
    .sort((a, b) => b.creado_en.localeCompare(a.creado_en) || a.nombre.localeCompare(b.nombre, "es"));
}

export function carpetasDe(lista: ArchivoVista[]): string[] {
  return [...new Set(lista.map((a) => a.carpeta))].sort((a, b) => a.localeCompare(b, "es"));
}

export function explicarErrorArchivo(codigo: string | undefined): string | null {
  if (codigo === "42501") return "No tienes permiso para hacer eso con este archivo.";
  if (codigo === "23503") return "La construcción, el trabajador o la persona elegida ya no está. Recarga la pantalla.";
  if (codigo === "23505") return "Ya está compartido con esa persona.";
  if (codigo === "23514") return "Revisa los datos: el nombre o la carpeta están vacíos, o el archivo pasa de 25 MB.";
  return null;
}
