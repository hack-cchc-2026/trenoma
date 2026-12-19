/**
 * Pide el plano de una obra a PLANO (`GET /api/plano?obra_id=`, contrato `API.verPlano`).
 * `empresa_id` no se manda: el servicio lo lee del token.
 */
import { API, ErrorApi, Plano } from "@trenoma/contracts";

export interface PedirPlano {
  obraId: string;
  /** JWT del login del equipo (`@trenoma/login`). */
  token: string;
  /** Origen del servicio, por ejemplo "http://localhost:4003". Vacío = mismo origen (detrás de Nginx). */
  base?: string;
  signal?: AbortSignal;
}

export class ErrorPlano extends Error {
  constructor(
    message: string,
    readonly codigo: ErrorApi["error"]["codigo"] | "red" | "respuesta_invalida",
  ) {
    super(message);
    this.name = "ErrorPlano";
  }
}

const MENSAJES: Partial<Record<ErrorPlano["codigo"], string>> = {
  sin_sesion: "Tu sesión venció. Vuelve a entrar para ver el plano.",
  sin_permiso: "Tu rol no puede ver el plano de esta obra.",
  no_existe: "Esta obra todavía no tiene plano. Súbelo desde la planilla de recintos.",
  red: "No se pudo traer el plano. Revisa la señal y vuelve a intentar.",
  respuesta_invalida: "El plano llegó con un formato que no se puede dibujar.",
};

export async function pedirPlano({ obraId, token, base = "", signal }: PedirPlano): Promise<Plano> {
  const url = `${base.replace(/\/$/, "")}${API.verPlano.ruta}?${new URLSearchParams({ obra_id: obraId })}`;
  let res: Response;
  try {
    res = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, signal });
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
