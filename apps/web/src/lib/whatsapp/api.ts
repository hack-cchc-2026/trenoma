/**
 * WhatsApp de cada persona, contra el puente (services/whatsapp): `GET` y `PUT /api/whatsapp`
 * (contratos `API.verWhatsApp` y `API.guardarWhatsApp`).
 */
import { API, ErrorApi, EstadoWhatsApp, type EntradaWhatsApp } from "@trenoma/contracts";

export class ErrorWhatsApp extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ErrorWhatsApp";
  }
}

export interface PedidoWhatsApp {
  /** JWT del login. */
  token: string;
  /** Origen del puente, por ejemplo "http://localhost:4004". */
  base: string;
}

export const SIN_RED_WHATSAPP = "No se pudo hablar con el servicio de WhatsApp. Revisa que esté corriendo y vuelve a intentar.";

const MENSAJES: Partial<Record<ErrorApi["error"]["codigo"], string>> = {
  sin_sesion: "Tu sesión venció. Vuelve a entrar.",
  no_existe: "Esa persona no está en tu empresa.",
};

async function llamar(metodo: "GET" | "PUT", { token, base }: PedidoWhatsApp, cuerpo?: EntradaWhatsApp): Promise<EstadoWhatsApp> {
  let res: Response;
  try {
    res = await fetch(`${base.replace(/\/$/, "")}${API.verWhatsApp.ruta}`, {
      method: metodo,
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json", ...(cuerpo ? { "Content-Type": "application/json" } : {}) },
      ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new ErrorWhatsApp(SIN_RED_WHATSAPP);
  }
  const json: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const error = ErrorApi.safeParse(json);
    if (!error.success) throw new ErrorWhatsApp(SIN_RED_WHATSAPP);
    const { codigo, mensaje } = error.data.error;
    throw new ErrorWhatsApp(MENSAJES[codigo] ?? `${mensaje.replace(/\.$/, "")}.`);
  }
  const estado = EstadoWhatsApp.safeParse(json);
  if (!estado.success) throw new ErrorWhatsApp(SIN_RED_WHATSAPP);
  return estado.data;
}

export const pedirWhatsApp = (p: PedidoWhatsApp) => llamar("GET", p);
export const enviarWhatsApp = (p: PedidoWhatsApp, entrada: EntradaWhatsApp) => llamar("PUT", p, entrada);

/** "56912345678" → "+56 9 1234 5678". */
export function celularLegible(telefono: string | null): string {
  if (!telefono) return "";
  const m = /^56(9)(\d{4})(\d{4})$/.exec(telefono);
  return m ? `+56 ${m[1]} ${m[2]} ${m[3]}` : `+${telefono}`;
}
