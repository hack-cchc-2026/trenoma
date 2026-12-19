/**
 * Planos CAD de la obra en PLANO (`/api/plano/cad`, contratos `API.listarDibujosCad`, `verDibujoCad`,
 * `subirDibujoCad` y `borrarDibujoCad`). `empresa_id` no se manda: el servicio lo lee del token.
 */
import { API, DibujoCad, ErrorApi, ResultadoPlanoCad, ResumenDibujoCad, type EntradaPlanoDesdeCad } from "@trenoma/contracts";

export interface PedirCad {
  obraId: string;
  /** JWT de la sesión. */
  token: string;
  /** Origen de PLANO, por ejemplo "http://plano:4003". */
  base: string;
}

export class ErrorCadWeb extends Error {
  // Sin propiedad en el constructor, para que las pruebas lo corran con node directo.
  readonly codigo: ErrorApi["error"]["codigo"] | "red" | "respuesta_invalida" | "tiempo";
  readonly status: number;

  constructor(message: string, codigo: ErrorCadWeb["codigo"], status: number) {
    super(message);
    this.name = "ErrorCadWeb";
    this.codigo = codigo;
    this.status = status;
  }
}

const MENSAJES: Partial<Record<ErrorCadWeb["codigo"], string>> = {
  sin_sesion: "Tu sesión venció. Vuelve a entrar.",
  sin_permiso: "Tu rol no puede subir ni borrar planos CAD.",
  no_existe: "Ese plano CAD ya no está en esta obra.",
  red: "No se pudo conectar con el servicio de planos. Revisa la señal y vuelve a intentar.",
  respuesta_invalida: "El plano llegó con un formato que no se puede dibujar.",
  interno: "El servicio de planos no pudo procesar este plano. Prueba sin separar plantas, marca menos capas como muros o expórtalo a DXF.",
  tiempo: "El servicio de planos tardó demasiado. Prueba con un archivo más liviano o vuelve a intentar en un rato.",
};

/** Tiempo máximo por llamada. Subir y pasar convierten el dibujo: tardan más, pero cortan antes que Nginx (150 s). */
export const TIEMPO_CAD_MS = { leer: 30_000, convertir: 120_000 } as const;

function url(base: string, ruta: string, obraId?: string) {
  return `${base.replace(/\/$/, "")}${ruta}${obraId ? `?${new URLSearchParams({ obra_id: obraId })}` : ""}`;
}

async function pedir(destino: string, { token, tiempoMs = TIEMPO_CAD_MS.leer, ...init }: RequestInit & { token: string; tiempoMs?: number }): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(destino, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${token}`, Accept: "application/json" },
      signal: AbortSignal.timeout(tiempoMs),
    });
  } catch (e) {
    if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) throw new ErrorCadWeb(MENSAJES.tiempo!, "tiempo", 504);
    throw new ErrorCadWeb(MENSAJES.red!, "red", 502);
  }
  const cuerpo: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const error = ErrorApi.safeParse(cuerpo);
    const codigo = error.success ? error.data.error.codigo : "interno";
    // Los errores de validación del archivo vienen escritos para la persona: van tal cual.
    const mensaje = codigo === "entrada_invalida" || codigo === "estado_invalido" ? error.data?.error.mensaje : undefined;
    throw new ErrorCadWeb(mensaje ?? MENSAJES[codigo] ?? `El servicio de planos respondió ${res.status}.`, codigo, res.status);
  }
  return cuerpo;
}

function validar<T>(esquema: { safeParse(v: unknown): { success: true; data: T } | { success: false } }, cuerpo: unknown): T {
  const r = esquema.safeParse(cuerpo);
  if (!r.success) throw new ErrorCadWeb(MENSAJES.respuesta_invalida!, "respuesta_invalida", 502);
  return r.data;
}

export async function listarDibujosCad({ obraId, token, base }: PedirCad): Promise<ResumenDibujoCad[]> {
  return validar(ResumenDibujoCad.array(), await pedir(url(base, API.listarDibujosCad.ruta, obraId), { token }));
}

export async function verDibujoCad({ obraId, token, base, id }: PedirCad & { id: string }): Promise<DibujoCad> {
  const ruta = API.verDibujoCad.ruta.replace(":id", encodeURIComponent(id));
  return validar(DibujoCad, await pedir(url(base, ruta, obraId), { token }));
}

export async function borrarDibujoCad({ obraId, token, base, id }: PedirCad & { id: string }): Promise<ResumenDibujoCad> {
  const ruta = API.borrarDibujoCad.ruta.replace(":id", encodeURIComponent(id));
  return validar(ResumenDibujoCad, await pedir(url(base, ruta, obraId), { token, method: "DELETE" }));
}

/** Reenvía el archivo tal cual a PLANO, que lo valida y lo convierte. */
export async function subirDibujoCad({ obraId, token, base, archivo }: PedirCad & { archivo: File }): Promise<ResumenDibujoCad> {
  const form = new FormData();
  form.set("archivo", archivo, archivo.name);
  form.set("obra_id", obraId);
  return validar(ResumenDibujoCad, await pedir(url(base, API.subirDibujoCad.ruta), { token, method: "POST", body: form, tiempoMs: TIEMPO_CAD_MS.convertir }));
}

/** 3.23 · Pasa un plano CAD subido al plano de la obra (`POST /api/plano/cad/:id/plano`). */
export async function pasarCadAPlano({ token, base, id, entrada }: Omit<PedirCad, "obraId"> & { id: string; entrada: EntradaPlanoDesdeCad }): Promise<ResultadoPlanoCad> {
  const ruta = API.planoDesdeCad.ruta.replace(":id", encodeURIComponent(id));
  return validar(
    ResultadoPlanoCad,
    await pedir(url(base, ruta), {
      token,
      method: "POST",
      body: JSON.stringify(entrada),
      headers: { "Content-Type": "application/json" },
      tiempoMs: TIEMPO_CAD_MS.convertir,
    }),
  );
}

/** Revisión antes de subir, en el navegador: el servicio vuelve a revisar el contenido. */
export function revisarArchivoCad(archivo: { name: string; size: number }, limite: number): string | null {
  if (!/\.(dwg|dxf)$/i.test(archivo.name)) return "Sube un plano .dwg o .dxf.";
  if (archivo.size === 0) return "El archivo está vacío.";
  if (archivo.size > limite) return "El archivo supera los 15 MB. Borra lo que no se usa (comando PURGE) o expórtalo sin imágenes.";
  return null;
}
