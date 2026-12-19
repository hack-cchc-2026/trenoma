import {
  calzaBusqueda,
  CARPETA_GENERAL,
  CARPETAS,
  extensionDe,
  textoDeArchivo,
  tipoLegible,
  type CarpetaFija,
  type NodoCarpeta,
  type OrigenArchivo,
  type Rol,
} from "@trenoma/contracts";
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

export const CARPETA_INICIAL = CARPETA_GENERAL;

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

export { extensionDe as extension, tipoLegible };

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

export type { OrigenArchivo };

export const ORIGEN: Record<OrigenArchivo, string> = {
  subido: "Subido",
  foto: "Foto de hallazgo",
  cad: "Plano CAD",
  ia: "Escrito por el agente",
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
  /** Lo que escribió quien lo subió. Dónde aparece lo dice `ruta`. */
  carpeta: string;
  /** Carpetas en que está, según `ubicarArchivo` de contracts. */
  ruta: NodoCarpeta[];
  obra: Ref | null;
  /** null si lo escribió el agente. */
  subido_por: Ref | null;
  creado_en: string;
  trabajador: Ref | null;
  /** Código del hallazgo, en fotos y documentos del agente. */
  hallazgo: string | null;
  compartido_con: Ref[];
  /** Puede renombrar, mover, compartir y borrar (solo archivos subidos). */
  puede_editar: boolean;
  /** Página donde se ve (visor CAD, documento del agente). */
  enlace: string | null;
}

/** `todas`, `empresa` (los que valen para toda la empresa) o el id de una construcción. */
export type FiltroObra = "todas" | "empresa" | (string & {});

const masNuevo = (a: ArchivoVista, b: ArchivoVista) => Date.parse(b.creado_en) - Date.parse(a.creado_en) || a.nombre.localeCompare(b.nombre, "es");

export const deObra = (lista: ArchivoVista[], obra: FiltroObra) =>
  lista.filter((a) => obra === "todas" || (obra === "empresa" ? a.obra === null : a.obra?.id === obra));

/** Busca en todas las carpetas: nombre, tipo, carpeta, quién lo subió, construcción, trabajador y código. Lo más nuevo primero. */
export const buscarArchivos = (lista: ArchivoVista[], texto: string): ArchivoVista[] =>
  lista.filter((a) => calzaBusqueda(texto, textoDeArchivo(a, a.carpeta, a.obra?.nombre))).sort(masNuevo);

// ─── Carpetas ────────────────────────────────────────────────────────────────

export interface CarpetaVista {
  ruta: NodoCarpeta[];
  /** Archivos que tiene, contando los de sus subcarpetas. */
  total: number;
}

const dentro = (a: ArchivoVista, ruta: readonly NodoCarpeta[]) => ruta.every((n, i) => a.ruta[i]?.id === n.id);

/** Los que están en esa carpeta y no en una subcarpeta, lo más nuevo primero. */
export const archivosEn = (lista: ArchivoVista[], ruta: readonly NodoCarpeta[]): ArchivoVista[] =>
  lista.filter((a) => a.ruta.length === ruta.length && dentro(a, ruta)).sort(masNuevo);

/**
 * Lo que hay dentro de una carpeta: las fijas en su orden, aunque estén vacías, y después las demás por nombre. Cada
 * trabajador de la plantilla tiene la suya aunque todavía no tenga archivos.
 */
export function subcarpetas(lista: ArchivoVista[], ruta: readonly NodoCarpeta[], trabajadores: readonly Ref[]): CarpetaVista[] {
  let fijas: readonly CarpetaFija[] | undefined = CARPETAS;
  for (const { id } of ruta) fijas = fijas?.find((c) => c.id === id)?.hijas;
  const hijas = new Map<string, NodoCarpeta>((fijas ?? []).map(({ id, nombre }) => [id, { id, nombre }]));
  const otras = new Map<string, NodoCarpeta>(ruta.length === 1 && ruta[0]!.id === "trabajadores" ? trabajadores.map((t) => [t.id, t]) : []);
  for (const a of lista) {
    const n = a.ruta[ruta.length];
    if (n && dentro(a, ruta) && !hijas.has(n.id) && !otras.has(n.id)) otras.set(n.id, n);
  }
  return [...hijas.values(), ...[...otras.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"))].map(({ id, nombre }) => {
    const suya = [...ruta, { id, nombre }];
    return { ruta: suya, total: lista.filter((a) => dentro(a, suya)).length };
  });
}

/** Carpetas cuyo nombre calza con lo buscado. Con "reyes" aparece la carpeta de J. Reyes. */
export function buscarCarpetas(lista: ArchivoVista[], texto: string, trabajadores: readonly Ref[]): CarpetaVista[] {
  const halladas: CarpetaVista[] = [];
  const recorrer = (ruta: NodoCarpeta[]) => {
    for (const c of subcarpetas(lista, ruta, trabajadores)) {
      if (calzaBusqueda(texto, c.ruta.at(-1)!.nombre)) halladas.push(c);
      recorrer(c.ruta);
    }
  };
  recorrer([]);
  return halladas;
}

/** Para la dirección: `?carpeta=trabajadores/tra-reyes`. */
export const claveDeRuta = (ruta: readonly NodoCarpeta[]): string => ruta.map((n) => encodeURIComponent(n.id)).join("/");

/** La ruta de una clave. Si una parte ya no existe, queda en la carpeta anterior. */
export function rutaDeClave(clave: string | null, lista: ArchivoVista[], trabajadores: readonly Ref[]): NodoCarpeta[] {
  let ruta: NodoCarpeta[] = [];
  for (const parte of (clave ?? "").split("/").filter(Boolean)) {
    let id = parte;
    try {
      id = decodeURIComponent(parte);
    } catch {
      // Una dirección escrita a mano con un % suelto: se busca tal cual.
    }
    const c = subcarpetas(lista, ruta, trabajadores).find((x) => x.ruta.at(-1)!.id === id);
    if (!c) break;
    ruta = c.ruta;
  }
  return ruta;
}

/** Con qué parte el formulario de subir, según la carpeta abierta. */
export function datosDeCarpeta(ruta: readonly NodoCarpeta[]): { carpeta: string; trabajador_id: string | null } {
  if (ruta[0]?.id === "trabajadores") return { carpeta: CARPETA_INICIAL, trabajador_id: ruta[1]?.id ?? null };
  if (ruta[0]?.id === "planos") return { carpeta: "Planos", trabajador_id: null };
  return { carpeta: (ruta[1]?.id === "empresa" && ruta[2]?.nombre) || CARPETA_INICIAL, trabajador_id: null };
}

/** Las carpetas que ya escribió la gente, para sugerirlas. */
export const carpetasDe = (lista: ArchivoVista[]): string[] =>
  [...new Set(lista.filter((a) => a.origen === "subido").map((a) => a.carpeta))].sort((a, b) => a.localeCompare(b, "es"));

export function explicarErrorArchivo(codigo: string | undefined): string | null {
  if (codigo === "42501") return "No tienes permiso para hacer eso con este archivo.";
  if (codigo === "23503") return "La construcción, el trabajador o la persona elegida ya no está. Recarga la pantalla.";
  if (codigo === "23505") return "Ya está compartido con esa persona.";
  if (codigo === "23514") return "Revisa los datos: el nombre o la carpeta están vacíos, o el archivo pasa de 25 MB.";
  return null;
}
