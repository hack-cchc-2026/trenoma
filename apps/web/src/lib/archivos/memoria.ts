import "server-only";
import { obra, usuarios } from "@trenoma/contracts/ejemplos";

/** Fila de `archivo` con a quién se compartió, como en la base (0009). */
export interface ArchivoMemoria {
  id: string;
  empresa_id: string;
  obra_id: string | null;
  nombre: string;
  tipo: string;
  peso: number;
  carpeta: string;
  subido_por: string;
  trabajador_id: string | null;
  creado_en: string;
  compartido_con: string[];
  /** Contenido del archivo. En modo de ejemplo vive en memoria. */
  datos: Buffer;
}

const texto = (s: string) => Buffer.from(s, "utf8");
const hace = (dias: number) => new Date(Date.now() - dias * 24 * 60 * 60 * 1000).toISOString();

/** Modo de ejemplo: archivos en memoria, con las mismas reglas que pone la base. Se borran al reiniciar. */
export const memoriaArchivos = ((globalThis as { __archivosEjemplo?: ArchivoMemoria[] }).__archivosEjemplo ??= [
  {
    id: "arc-especificaciones",
    empresa_id: obra.empresa_id,
    obra_id: obra.id,
    nombre: "Especificaciones técnicas Los Aromos.txt",
    tipo: "text/plain",
    peso: 0,
    carpeta: "Especificaciones",
    subido_por: usuarios.jefa_obra.sub,
    trabajador_id: null,
    creado_en: hace(6),
    compartido_con: [usuarios.capataz.sub],
    datos: texto("Especificaciones técnicas (ficticias) del Edificio Los Aromos.\n"),
  },
  {
    id: "arc-contrato-reyes",
    empresa_id: obra.empresa_id,
    obra_id: null,
    nombre: "Contrato J. Reyes.txt",
    tipo: "text/plain",
    peso: 0,
    carpeta: "Contratos",
    subido_por: usuarios.jefa_obra.sub,
    trabajador_id: "tra-reyes",
    creado_en: hace(3),
    compartido_con: [],
    datos: texto("Contrato de trabajo ficticio de J. Reyes.\n"),
  },
  {
    id: "arc-charla",
    empresa_id: obra.empresa_id,
    obra_id: obra.id,
    nombre: "Registro charla de seguridad.txt",
    tipo: "text/plain",
    peso: 0,
    carpeta: "Seguridad",
    subido_por: usuarios.capataz.sub,
    trabajador_id: null,
    creado_en: hace(1),
    compartido_con: [],
    datos: texto("Charla de 5 minutos (ficticia): uso de arnés en losa.\n"),
  },
].map((a) => ({ ...a, peso: a.datos.length })));

/** Misma regla que `archivo_leer` de 0009. */
export const veArchivo = (a: ArchivoMemoria, yo: string, empresa: string, todo: boolean) =>
  a.empresa_id === empresa && (todo || a.subido_por === yo || a.compartido_con.includes(yo));

/** Misma regla que `archivo_editar` y `archivo_borrar`. */
export const editaArchivo = (a: ArchivoMemoria, yo: string, empresa: string, todo: boolean) =>
  a.empresa_id === empresa && (todo || a.subido_por === yo);
