/**
 * Pide el plano de una obra a PLANO (`GET /api/plano?obra_id=`, contrato `API.verPlano`) y sus
 * hallazgos al agente (`GET /api/hallazgos?obra_id=`, contrato `API.listarHallazgos`).
 * `empresa_id` no se manda: el servicio lo lee del token.
 */
import { API, ErrorApi, Hallazgo, Plano } from "@trenoma/contracts";


/** Ninguna llamada a PLANO espera más de 30 s: si está ocupado, se avisa en vez de colgar la pantalla. */
const TOPE_PLANO_MS = 30_000;
const conTope = (signal?: AbortSignal) => (signal ? AbortSignal.any([signal, AbortSignal.timeout(TOPE_PLANO_MS)]) : AbortSignal.timeout(TOPE_PLANO_MS));

export interface PedirPlano {
  obraId: string;
  /** JWT del login del equipo (`@trenoma/login`). */
  token: string;
  /** Origen del servicio, por ejemplo "http://localhost:4003". Vacío = mismo origen (detrás de Nginx). */
  base?: string;
  signal?: AbortSignal;
}

export class ErrorPlano extends Error {
  // Sin propiedad en el constructor, para que las pruebas lo corran con node directo.
  readonly codigo: ErrorApi["error"]["codigo"] | "red" | "respuesta_invalida";

  constructor(message: string, codigo: ErrorPlano["codigo"]) {
    super(message);
    this.name = "ErrorPlano";
    this.codigo = codigo;
  }
}

const MENSAJES: Partial<Record<ErrorPlano["codigo"], string>> = {
  sin_sesion: "Tu sesión venció. Vuelve a entrar para ver el plano.",
  sin_permiso: "Tu rol no puede ver el plano de esta obra.",
  no_existe: "Esta construcción todavía no tiene un plano cargado.",
  red: "No se pudo traer el plano. Revisa la señal y vuelve a intentar.",
  respuesta_invalida: "El plano llegó con un formato que no se puede dibujar.",
};

export async function pedirPlano({ obraId, token, base = "", signal }: PedirPlano): Promise<Plano> {
  const url = `${base.replace(/\/$/, "")}${API.verPlano.ruta}?${new URLSearchParams({ obra_id: obraId })}`;
  let res: Response;
  try {
    res = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, signal: conTope(signal) });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new ErrorPlano(MENSAJES.red!, "red");
  }
  const cuerpo: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const error = ErrorApi.safeParse(cuerpo);
    const codigo = error.success ? error.data.error.codigo : "interno";
    throw new ErrorPlano(MENSAJES[codigo] ?? (error.success ? error.data.error.mensaje : `Error ${res.status}`), codigo);
  }
  const plano = Plano.safeParse(cuerpo);
  if (!plano.success) throw new ErrorPlano(MENSAJES.respuesta_invalida!, "respuesta_invalida");
  return plano.data;
}

const MENSAJES_HALLAZGOS: Partial<Record<ErrorPlano["codigo"], string>> = {
  sin_sesion: "Tu sesión venció. Vuelve a entrar para ver los hallazgos.",
  sin_permiso: "Tu rol no puede ver los hallazgos de esta obra.",
  red: "No se pudieron traer los hallazgos. Revisa la señal y vuelve a intentar.",
  respuesta_invalida: "Los hallazgos llegaron con un formato que no se puede dibujar.",
};

/** Ruta que todavía no existe en el servicio: responde 404 sin el `ErrorApi` del contrato. */
export const SIN_RUTA_HALLAZGOS = "Los hallazgos todavía no llegan al plano en este sitio.";

/** Hallazgos de la obra para la capa de hallazgos del visor. Mismos parámetros que `pedirPlano`. */
export async function pedirHallazgos({ obraId, token, base = "", signal }: PedirPlano): Promise<Hallazgo[]> {
  const url = `${base.replace(/\/$/, "")}${API.listarHallazgos.ruta}?${new URLSearchParams({ obra_id: obraId })}`;
  let res: Response;
  try {
    res = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, signal: conTope(signal) });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new ErrorPlano(MENSAJES_HALLAZGOS.red!, "red");
  }
  const cuerpo: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const error = ErrorApi.safeParse(cuerpo);
    if (!error.success && res.status === 404) throw new ErrorPlano(SIN_RUTA_HALLAZGOS, "no_existe");
    const codigo = error.success ? error.data.error.codigo : "interno";
    throw new ErrorPlano(MENSAJES_HALLAZGOS[codigo] ?? (error.success ? error.data.error.mensaje : `Error ${res.status}`), codigo);
  }
  const lista = Hallazgo.array().safeParse(cuerpo);
  if (!lista.success) throw new ErrorPlano(MENSAJES_HALLAZGOS.respuesta_invalida!, "respuesta_invalida");
  return lista.data;
}

/** 3.23 · Guarda el plano editado (`PUT /api/plano`, contrato `API.guardarPlano`). */
export async function guardarPlano({ plano, token, base = "" }: { plano: Plano; token: string; base?: string }): Promise<Plano> {
  let res: Response;
  try {
    res = await fetch(`${base.replace(/\/$/, "")}${API.guardarPlano.ruta}`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(plano),
      signal: conTope(),
    });
  } catch {
    throw new ErrorPlano("No se pudo guardar el plano. Revisa la señal y vuelve a intentar.", "red");
  }
  const cuerpo: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const error = ErrorApi.safeParse(cuerpo);
    const codigo = error.success ? error.data.error.codigo : "interno";
    const mensaje = codigo === "sin_permiso" ? "Solo la jefa de obra y oficina técnica editan el plano." : error.success ? error.data.error.mensaje : `Error ${res.status}`;
    throw new ErrorPlano(mensaje, codigo);
  }
  const guardado = Plano.safeParse(cuerpo);
  if (!guardado.success) throw new ErrorPlano(MENSAJES.respuesta_invalida!, "respuesta_invalida");
  return guardado.data;
}
