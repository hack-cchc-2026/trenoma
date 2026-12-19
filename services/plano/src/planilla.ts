/**
 * Lectura de la planilla de recintos (xlsx, xls, ods o csv) con SheetJS.
 *
 * Devuelve filas `FilaRecinto` del contrato (codigo, nombre, nivel, m2) y, si la
 * planilla los trae, datos extra para ubicar cada recinto (ancho, largo, x, y, altura).
 *
 * Columnas reconocidas (sin importar mayúsculas, tildes ni espacios):
 *   código / zona / id · recinto / nombre (obligatoria) · piso / nivel
 *   m2 / superficie / área · ancho · largo · x · y · altura
 * Basta con "recinto" y "m2".
 */
import { FilaRecinto } from "@trenoma/contracts";
import * as XLSX from "xlsx";
import { redondear } from "./util.ts";

export const MAX_FILAS = 2000;

/** Fila del contrato más los datos opcionales de ubicación que traiga la planilla. */
export interface FilaPlanilla extends FilaRecinto {
  /** Número de fila como lo ve la persona en Excel (o posición en la lista). */
  fila: number;
  ancho: number | null;
  largo: number | null;
  x: number | null;
  y: number | null;
  altura: number | null;
}

export interface ResultadoLectura {
  filas: FilaPlanilla[];
  hoja: string | null;
  avisos: string[];
}

export class ErrorPlanilla extends Error {
  readonly detalles: string[];
  constructor(message: string, detalles: string[] = []) {
    super(message);
    this.name = "ErrorPlanilla";
    this.detalles = detalles;
  }
}

type Campo = "codigo" | "nombre" | "nivel" | "m2" | "ancho" | "largo" | "x" | "y" | "altura";

const ALIAS: Record<Campo, string[]> = {
  codigo: ["codigo", "cod", "zona", "zonaid", "id", "idrecinto", "codigorecinto"],
  nombre: ["recinto", "nombre", "nombrerecinto", "espacio", "ambiente", "local"],
  nivel: ["piso", "nivel", "planta"],
  m2: ["m2", "superficie", "superficiem2", "area", "aream2", "sup", "supm2", "metroscuadrados", "superficieutil"],
  ancho: ["ancho", "anchom", "frente"],
  largo: ["largo", "largom", "fondo", "profundidad"],
  x: ["x", "posx", "xm"],
  y: ["y", "posy", "ym"],
  altura: ["altura", "alturam", "alto", "h"],
};

export function normalizarEncabezado(valor: unknown): string {
  return String(valor ?? "")
    .normalize("NFKD") // también convierte "²" en "2"
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function campoDeEncabezado(valor: unknown): Campo | null {
  const n = normalizarEncabezado(valor);
  if (!n) return null;
  for (const [campo, alias] of Object.entries(ALIAS) as [Campo, string[]][]) {
    if (alias.includes(n)) return campo;
  }
  return null;
}

/** Convierte "12,5", "12.5 m²", "1.234,5" o un número en número. NaN si no se puede. */
export function aNumero(valor: unknown): number | null {
  if (valor === null || valor === undefined || valor === "") return null;
  if (typeof valor === "number") return Number.isFinite(valor) ? valor : Number.NaN;
  let s = String(valor)
    .normalize("NFKD")
    .replace(/m2|mts?2?|metros?/gi, "")
    .replace(/\s/g, "");
  if (!s) return null;
  if (s.includes(",") && s.includes(".")) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(s)) return Number.NaN;
  return Number(s);
}

/** "Piso 2", "2", "-1", "Sótano 1" → número de nivel. NaN si no se puede. */
export function aNivel(valor: unknown): number | null {
  if (valor === null || valor === undefined || valor === "") return null;
  if (typeof valor === "number") return Number.isInteger(valor) ? valor : Number.NaN;
  const m = String(valor).match(/-?\d+/);
  if (!m) return Number.NaN;
  const n = Number(m[0]);
  const s = normalizarEncabezado(valor);
  if (s.startsWith("sotano") || s.startsWith("subterraneo")) return -Math.abs(n);
  return n;
}

function texto(valor: unknown): string | null {
  if (valor === null || valor === undefined) return null;
  const s = String(valor).trim();
  return s ? s : null;
}

function esBinario(buf: Uint8Array): boolean {
  const zip = buf[0] === 0x50 && buf[1] === 0x4b; // xlsx, ods
  const ole = buf[0] === 0xd0 && buf[1] === 0xcf && buf[2] === 0x11 && buf[3] === 0xe0; // xls
  return zip || ole;
}

function leerLibro(buf: Uint8Array): XLSX.WorkBook {
  try {
    if (esBinario(buf)) return XLSX.read(buf, { type: "buffer", cellDates: false, cellFormula: false });
    // CSV: se decodifica como UTF-8 para no perder tildes, y se detecta ; , o tabulador.
    const txt = new TextDecoder("utf-8").decode(buf).replace(/^\uFEFF/, "");
    const primera = txt.split(/\r?\n/, 1)[0] ?? "";
    const cuenta = (c: string) => primera.split(c).length - 1;
    const sep = [";", "\t"].find((c) => cuenta(c) > cuenta(",")) ?? ",";
    return XLSX.read(txt, { type: "string", FS: sep, raw: true });
  } catch (e) {
    throw new ErrorPlanilla("No pude abrir el archivo como planilla (xlsx, xls, ods o csv).", [String(e)]);
  }
}

/** Busca, en las primeras 15 filas, la fila de encabezados (tiene "recinto" y "m2" o "ancho"+"largo"). */
function buscarEncabezado(matriz: unknown[][]): { indice: number; columnas: Map<Campo, number> } | null {
  for (let i = 0; i < Math.min(matriz.length, 15); i++) {
    const columnas = new Map<Campo, number>();
    (matriz[i] ?? []).forEach((celda, j) => {
      const campo = campoDeEncabezado(celda);
      if (campo && !columnas.has(campo)) columnas.set(campo, j);
    });
    if (columnas.has("nombre") && (columnas.has("m2") || (columnas.has("ancho") && columnas.has("largo")))) {
      return { indice: i, columnas };
    }
  }
  return null;
}

export function leerPlanilla(buf: Uint8Array, opciones: { hoja?: string } = {}): ResultadoLectura {
  if (!buf || buf.length === 0) throw new ErrorPlanilla("La planilla está vacía.");
  const libro = leerLibro(buf);
  if (opciones.hoja && !libro.Sheets[opciones.hoja]) {
    throw new ErrorPlanilla(`No existe la hoja "${opciones.hoja}".`, [`Hojas: ${libro.SheetNames.join(", ")}`]);
  }
  const candidatas = opciones.hoja ? [opciones.hoja] : libro.SheetNames;

  for (const nombreHoja of candidatas) {
    const hoja = libro.Sheets[nombreHoja];
    if (!hoja) continue;
    const matriz = XLSX.utils.sheet_to_json<unknown[]>(hoja, { header: 1, raw: true, defval: null, blankrows: true });
    const enc = buscarEncabezado(matriz);
    if (!enc) continue;
    // Fila real de la hoja (por si los datos no parten en A1), para que los errores calcen con Excel.
    const filaInicial = hoja["!ref"] ? XLSX.utils.decode_range(hoja["!ref"]).s.r : 0;
    const { filas, avisos } = convertirFilas(matriz, enc.indice, enc.columnas, filaInicial);
    return { filas: asignarCodigos(filas, avisos), avisos, hoja: esBinario(buf) ? nombreHoja : null };
  }

  throw new ErrorPlanilla(
    'No encontré una fila de encabezados con la columna "recinto" y la columna "m2" (o "ancho" y "largo").',
    [`Hojas revisadas: ${candidatas.join(", ")}`],
  );
}

type FilaSinCodigo = Omit<FilaPlanilla, "codigo"> & { codigo: string | null };

function convertirFilas(
  matriz: unknown[][],
  indiceEncabezado: number,
  columnas: Map<Campo, number>,
  filaInicial: number,
): { filas: FilaSinCodigo[]; avisos: string[] } {
  const filas: FilaSinCodigo[] = [];
  const errores: string[] = [];
  const avisos: string[] = [];
  const celda = (fila: unknown[], campo: Campo) => {
    const j = columnas.get(campo);
    return j === undefined ? null : (fila[j] ?? null);
  };

  for (let i = indiceEncabezado + 1; i < matriz.length; i++) {
    const fila = matriz[i] ?? [];
    const nFila = i + 1 + filaInicial;
    if (fila.every((c) => c === null || String(c).trim() === "")) continue;

    const nombre = texto(celda(fila, "nombre"));
    if (!nombre) {
      errores.push(`Fila ${nFila}: falta el nombre del recinto.`);
      continue;
    }
    const num = (campo: Campo) => {
      const v = aNumero(celda(fila, campo));
      if (Number.isNaN(v)) {
        errores.push(`Fila ${nFila} (${nombre}): "${String(celda(fila, campo))}" no es un número válido en ${campo}.`);
        return null;
      }
      if (v !== null && v <= 0 && campo !== "x" && campo !== "y") {
        errores.push(`Fila ${nFila} (${nombre}): ${campo} debe ser mayor que 0.`);
        return null;
      }
      return v;
    };
    const m2 = num("m2");
    const ancho = num("ancho");
    const largo = num("largo");
    const x = num("x");
    const y = num("y");
    const altura = num("altura");
    let nivel = aNivel(celda(fila, "nivel"));
    if (Number.isNaN(nivel)) {
      errores.push(`Fila ${nFila} (${nombre}): el piso "${String(celda(fila, "nivel"))}" no es válido.`);
      nivel = null;
    }
    const tieneMedidas = ancho !== null && largo !== null;
    if (m2 === null && !tieneMedidas) {
      errores.push(`Fila ${nFila} (${nombre}): falta la superficie en m² (o ancho y largo).`);
      continue;
    }
    if ((x === null) !== (y === null)) {
      avisos.push(`Fila ${nFila} (${nombre}): tiene solo una coordenada (x o y); la ubiqué automáticamente.`);
    }
    if (m2 !== null && tieneMedidas && Math.abs(ancho * largo - m2) / m2 > 0.05) {
      avisos.push(
        `Fila ${nFila} (${nombre}): ancho × largo da ${redondear(ancho * largo, 2)} m² y la planilla dice ${m2} m²; dibujé ancho × largo.`,
      );
    }

    const conXY = x !== null && y !== null;
    filas.push({
      fila: nFila,
      codigo: texto(celda(fila, "codigo")),
      nombre,
      nivel: nivel ?? 1,
      m2: m2 ?? redondear(ancho! * largo!, 4),
      ancho,
      largo,
      x: conXY ? x : null,
      y: conXY ? y : null,
      altura,
    });
    if (filas.length > MAX_FILAS) throw new ErrorPlanilla(`La planilla supera el máximo de ${MAX_FILAS} recintos.`);
  }

  if (errores.length) throw new ErrorPlanilla("La planilla tiene filas que no pude leer.", errores);
  if (!filas.length) throw new ErrorPlanilla("La planilla no tiene recintos debajo de los encabezados.");
  return { filas, avisos };
}

function slug(s: string): string {
  return (
    s
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "RECINTO"
  );
}

/** El contrato pide un código único por obra: usa el de la planilla o arma P{nivel}-{NOMBRE}. */
function asignarCodigos(filas: FilaSinCodigo[], avisos: string[]): FilaPlanilla[] {
  const usados = new Set<string>();
  return filas.map((f) => {
    const base = f.codigo ?? `P${f.nivel < 0 ? "S" + Math.abs(f.nivel) : f.nivel}-${slug(f.nombre)}`;
    let codigo = base;
    for (let n = 2; usados.has(codigo); n++) codigo = `${base}-${n}`;
    if (f.codigo && codigo !== f.codigo) avisos.push(`El código "${f.codigo}" está repetido; a la fila ${f.fila} le puse "${codigo}".`);
    usados.add(codigo);
    return { ...f, codigo };
  });
}

/** Filas del contrato (entrada de API.generarPlano), sin datos de ubicación. */
export function filasDesdeContrato(recintos: FilaRecinto[]): FilaPlanilla[] {
  if (recintos.length > MAX_FILAS) throw new ErrorPlanilla(`Se recibieron más de ${MAX_FILAS} recintos.`);
  const repetidos = recintos.map((r) => r.codigo).filter((c, i, todos) => todos.indexOf(c) !== i);
  if (repetidos.length) throw new ErrorPlanilla("Hay códigos de recinto repetidos.", [...new Set(repetidos)]);
  return recintos.map((r, i) => ({ ...r, fila: i + 1, ancho: null, largo: null, x: null, y: null, altura: null }));
}

/** Solo los campos del contrato, para guardar o reenviar las filas leídas. */
export function aFilasContrato(filas: FilaPlanilla[]): FilaRecinto[] {
  return filas.map(({ codigo, nombre, nivel, m2 }) => FilaRecinto.parse({ codigo, nombre, nivel, m2 }));
}
