import { z } from "zod";
import { FechaHora, Id, PersonaRef } from "./comun.ts";

/**
 * 3.30 · Archivos de la empresa ordenados en carpetas. La app y el agente usan las mismas reglas, así una persona
 * y la IA encuentran cada archivo en el mismo lugar.
 *
 * La carpeta no se guarda: se deduce de lo que ya sabe la base (trabajador, tipo de archivo y la carpeta que
 * escribió quien lo subió). Ver `ubicarArchivo`.
 */
export const CarpetaArchivo = z.enum(["trabajadores", "documentos", "planos", "fotos"]);
export type CarpetaArchivo = z.infer<typeof CarpetaArchivo>;

/** Un paso de la ruta: "Trabajadores" › "J. Reyes". El `id` no cambia aunque cambie el nombre. */
export const NodoCarpeta = z.object({ id: z.string().min(1), nombre: z.string().min(1) });
export type NodoCarpeta = z.infer<typeof NodoCarpeta>;

export interface CarpetaFija extends NodoCarpeta {
  hijas?: readonly CarpetaFija[];
}

/** Lo que escribe el agente: una propuesta por decidir, el informe de un hallazgo ya decidido o el reporte de un día. */
export const ClaseDocumento = z.enum(["propuesta", "informe", "diario"]);
export type ClaseDocumento = z.infer<typeof ClaseDocumento>;

/**
 * Carpetas que siempre están, en este orden, aunque no tengan nada. Dentro de `trabajadores` va una por persona,
 * y dentro de `documentos/empresa`, las que escribió la gente al subir.
 */
export const CARPETAS = [
  { id: "trabajadores", nombre: "Trabajadores" },
  {
    id: "documentos",
    nombre: "Documentos",
    hijas: [
      { id: "empresa", nombre: "De la empresa" },
      {
        id: "ia",
        nombre: "Del agente",
        hijas: [
          { id: "propuesta", nombre: "Propuestas por decidir" },
          { id: "informe", nombre: "Informes de hallazgos" },
          { id: "diario", nombre: "Reportes diarios" },
        ],
      },
    ],
  },
  {
    id: "planos",
    nombre: "Planos",
    hijas: [
      { id: "cad", nombre: "CAD (DWG y DXF)" },
      { id: "laminas", nombre: "Láminas y PDF" },
      { id: "bim", nombre: "Modelos BIM" },
    ],
  },
  { id: "fotos", nombre: "Fotos de hallazgos" },
] as const satisfies readonly (CarpetaFija & { id: CarpetaArchivo })[];

/** `subido`: lo subió una persona. `foto`: de un hallazgo. `cad`: plano del servicio PLANO. `ia`: lo escribió el agente. */
export const OrigenArchivo = z.enum(["subido", "foto", "cad", "ia"]);
export type OrigenArchivo = z.infer<typeof OrigenArchivo>;

/** Carpeta con que parte un archivo si la persona no escribe otra. */
export const CARPETA_GENERAL = "General";

export const extensionDe = (nombre: string): string => {
  const punto = nombre.lastIndexOf(".");
  return punto > 0 ? nombre.slice(punto + 1).toLowerCase() : "";
};

const sinTildes = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export interface DatosUbicacion {
  origen: OrigenArchivo;
  nombre: string;
  /** Solo `subido`: lo que escribió la persona en Carpeta. */
  carpeta?: string;
  trabajador?: NodoCarpeta | null;
  /** Solo `ia`. */
  clase?: ClaseDocumento;
}

function nodos(...ids: string[]): NodoCarpeta[] {
  const ruta: NodoCarpeta[] = [];
  let nivel: readonly CarpetaFija[] = CARPETAS;
  for (const id of ids) {
    const c = nivel.find((x) => x.id === id)!;
    ruta.push({ id: c.id, nombre: c.nombre });
    nivel = c.hijas ?? [];
  }
  return ruta;
}

/**
 * En qué carpeta va un archivo. Manda el trabajador: un contrato de J. Reyes va en su carpeta aunque diga
 * "Contratos". Después, si es un plano: por su extensión, o porque la persona escribió una carpeta "Planos…".
 */
export function ubicarArchivo({ origen, nombre, carpeta = CARPETA_GENERAL, trabajador, clase = "informe" }: DatosUbicacion): NodoCarpeta[] {
  if (origen === "foto") return nodos("fotos");
  if (origen === "cad") return nodos("planos", "cad");
  if (origen === "ia") return nodos("documentos", "ia", clase);
  if (trabajador) return [...nodos("trabajadores"), { id: trabajador.id, nombre: trabajador.nombre }];
  const ext = extensionDe(nombre);
  if (/^(dwg|dxf)$/.test(ext)) return nodos("planos", "cad");
  if (/^(ifc|ifczip|rvt|nwd|skp)$/.test(ext)) return nodos("planos", "bim");
  if (/^planos?\b/.test(sinTildes(carpeta.trim()))) return nodos("planos", "laminas");
  const propia = carpeta.trim() || CARPETA_GENERAL;
  const empresa = nodos("documentos", "empresa");
  return propia === CARPETA_GENERAL ? empresa : [...empresa, { id: propia, nombre: propia }];
}

/** "Trabajadores › J. Reyes" */
export const rutaLegible = (ruta: readonly NodoCarpeta[]): string => ruta.map((n) => n.nombre).join(" › ");

const TIPOS: [RegExp, string][] = [
  [/^(pdf)$/, "PDF"],
  [/^(jpe?g|png|webp|gif|heic|heif|bmp|tiff?|svg)$/, "Imagen"],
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
  const ext = extensionDe(nombre);
  for (const [patron, etiqueta] of TIPOS) if (patron.test(ext)) return etiqueta;
  if (mime.startsWith("image/")) return "Imagen";
  if (mime === "application/pdf") return "PDF";
  if (mime.startsWith("video/")) return "Video";
  if (mime.startsWith("audio/")) return "Audio";
  if (mime.startsWith("text/")) return "Texto";
  return "Archivo";
}

/** Un archivo como lo ve la persona del token: nunca vienen los que no puede abrir. */
export const ArchivoObra = z.object({
  /** El de la fila si es `subido`; "foto:…", "cad:…" o "ia:…" en los demás. */
  id: Id,
  origen: OrigenArchivo,
  nombre: z.string().min(1),
  /** "PDF", "Planilla", "Plano CAD"… */
  tipo: z.string().min(1),
  /** En bytes. null si no se sabe (fotos, CAD y documentos del agente). */
  peso: z.number().min(0).nullable(),
  /** Dónde está: la primera es una `CarpetaArchivo`. */
  ruta: z.array(NodoCarpeta).min(1),
  /** null: vale para toda la empresa. */
  obra_id: Id.nullable(),
  /** null si lo escribió el agente. */
  subido_por: PersonaRef.nullable(),
  creado_en: FechaHora,
  /** A quién corresponde: el dueño de la carpeta, o quien tiene asignado el hallazgo. */
  trabajador: PersonaRef.nullable(),
  /** Código del hallazgo, como "H-031", en fotos y documentos del agente. */
  hallazgo: z.string().nullable(),
  /** Página de la app donde se abre. */
  enlace: z.string().min(1),
});
export type ArchivoObra = z.infer<typeof ArchivoObra>;

export const EntradaArchivos = z.strictObject({
  obra_id: Id,
  /** Palabras del nombre, tipo, carpeta, persona o código. Tienen que estar todas. */
  texto: z.string().max(200).optional(),
  carpeta: CarpetaArchivo.optional(),
  trabajador_id: Id.optional(),
});
export type EntradaArchivos = z.infer<typeof EntradaArchivos>;

export const ListaArchivos = z.object({
  /** Lo más nuevo primero. */
  archivos: z.array(ArchivoObra),
  /** Si algo no se pudo leer, por ejemplo los planos CAD. */
  aviso: z.string().nullable(),
});
export type ListaArchivos = z.infer<typeof ListaArchivos>;

/** Palabras que no ayudan a encontrar nada: "contrato de Juan" busca "contrato" y "juan". */
const VACIAS = new Set(["a", "al", "con", "de", "del", "el", "en", "la", "las", "los", "para", "por", "un", "una", "y"]);

/** Cada palabra buscada está en el texto, sin importar tildes, mayúsculas ni plurales. */
export function calzaBusqueda(buscado: string, texto: string): boolean {
  const donde = sinTildes(texto);
  const palabras = sinTildes(buscado).split(/\s+/).filter(Boolean);
  const utiles = palabras.filter((p) => !VACIAS.has(p));
  return (utiles.length > 0 ? utiles : palabras).every(
    (p) => donde.includes(p) || (p.length > 4 && ((p.endsWith("s") && donde.includes(p.slice(0, -1))) || (p.endsWith("es") && donde.includes(p.slice(0, -2))))),
  );
}

/** Lo que mira el buscador de cada archivo. */
export const textoDeArchivo = (a: Pick<ArchivoObra, "nombre" | "tipo" | "ruta" | "subido_por" | "trabajador" | "hallazgo">, ...mas: (string | null | undefined)[]): string =>
  [a.nombre, a.tipo, rutaLegible(a.ruta), a.subido_por?.nombre, a.trabajador?.nombre, a.hallazgo, ...mas].filter(Boolean).join(" ");
