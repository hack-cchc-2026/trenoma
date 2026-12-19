import "server-only";
import { API, EntradaWhatsApp, type EstadoWhatsApp, type NumeroWhatsApp, type Token, type VinculoWhatsApp } from "@trenoma/contracts";
import { usuarios } from "@trenoma/contracts/ejemplos";
import { jwtSesion } from "@/lib/chat/sesion-api";
import { modoEjemplo } from "@/lib/entorno";
import { enviarWhatsApp, ErrorWhatsApp, pedirVinculo, pedirWhatsApp, type AccionVinculo, type PedidoWhatsApp } from "./api.ts";

/** Origen del puente de WhatsApp (services/whatsapp), por ejemplo "http://localhost:4004". Vacío = no conectado. */
export function urlWhatsApp(): string | null {
  return process.env.WHATSAPP_URL?.replace(/\/$/, "") || null;
}

export const SIN_WHATSAPP = "Reportar por WhatsApp todavía no está disponible en este sitio.";

export interface AjustesWhatsApp {
  /** false: este servidor no tiene el puente de WhatsApp. No es una falla, reintentar no sirve. */
  disponible: boolean;
  estado: EstadoWhatsApp | null;
  /** El número de la empresa y su QR. Solo para la jefa de obra; null para el resto. */
  vinculo: VinculoWhatsApp | null;
  aviso: string | null;
  error: string | null;
}

// Modo de ejemplo: los números quedan en memoria del servidor de Next, por persona.
const memoria = ((globalThis as { __whatsappEjemplo?: Record<string, NumeroWhatsApp> }).__whatsappEjemplo ??= {});

function estadoEjemplo(token: Token): EstadoWhatsApp {
  const numero = (t: Token): NumeroWhatsApp =>
    memoria[t.sub] ?? { usuario: { id: t.sub, nombre: t.nombre }, rol: t.rol, telefono: null, fijo: false, actualizado_por: null, actualizado_en: null };
  const empresa = Object.values(usuarios).filter((u) => u.empresa_id === token.empresa_id);
  return { conectado: false, numero_agente: null, mio: numero(token), equipo: token.rol === "jefa_obra" ? empresa.map(numero) : null };
}

async function pedido(): Promise<PedidoWhatsApp> {
  const base = urlWhatsApp();
  if (!base) throw new ErrorWhatsApp(SIN_WHATSAPP);
  const token = await jwtSesion();
  if (!token) throw new ErrorWhatsApp("Tu sesión venció. Vuelve a entrar.");
  return { base, token };
}

export async function whatsappDePantalla(token: Token): Promise<AjustesWhatsApp> {
  if (modoEjemplo()) {
    return { disponible: true, estado: estadoEjemplo(token), vinculo: null, aviso: "Modo de ejemplo: el número queda en memoria y nadie lo recibe por WhatsApp.", error: null };
  }
  // Sin WHATSAPP_URL en el .env. Ver services/whatsapp/README.md.
  if (!urlWhatsApp()) return { disponible: false, estado: null, vinculo: null, aviso: null, error: null };
  try {
    const p = await pedido();
    const vincula = API.verVinculoWhatsApp.roles.includes(token.rol);
    const [estado, vinculo] = await Promise.all([pedirWhatsApp(p), vincula ? pedirVinculo(p, "ver") : null]);
    return { disponible: true, estado, vinculo, aviso: null, error: null };
  } catch (e) {
    return { disponible: true, estado: null, vinculo: null, aviso: null, error: e instanceof ErrorWhatsApp ? e.message : "No se pudo leer tu WhatsApp. Vuelve a intentar." };
  }
}

/** Ver, vincular o desvincular el número de la empresa. El puente revisa el rol y saca la empresa del token. */
export async function vinculoWhatsApp(accion: AccionVinculo): Promise<VinculoWhatsApp> {
  if (modoEjemplo()) throw new ErrorWhatsApp("En el modo de ejemplo no se vincula WhatsApp.");
  return pedirVinculo(await pedido(), accion);
}

/** Quien llama ya revisó la sesión. El permiso sobre otra persona lo decide el puente (o aquí, en modo de ejemplo). */
export async function guardarNumero(token: Token, entrada: EntradaWhatsApp): Promise<EstadoWhatsApp> {
  if (!modoEjemplo()) return enviarWhatsApp(await pedido(), entrada);

  const { usuario_id = token.sub, telefono } = EntradaWhatsApp.parse(entrada);
  if (usuario_id !== token.sub && token.rol !== "jefa_obra") throw new ErrorWhatsApp("Solo la jefa de obra puede cambiar el WhatsApp de otra persona.");
  const persona = Object.values(usuarios).find((u) => u.sub === usuario_id && u.empresa_id === token.empresa_id);
  if (!persona) throw new ErrorWhatsApp("Esa persona no está en tu empresa.");
  const otro = Object.values(memoria).find((n) => n.telefono === telefono && n.usuario.id !== usuario_id);
  if (telefono && otro) throw new ErrorWhatsApp(`Ese número ya es de ${otro.usuario.nombre}.`);
  if (telefono === null) delete memoria[usuario_id];
  else
    memoria[usuario_id] = {
      usuario: { id: persona.sub, nombre: persona.nombre },
      rol: persona.rol,
      telefono,
      fijo: false,
      actualizado_por: { id: token.sub, nombre: token.nombre },
      actualizado_en: new Date().toISOString(),
    };
  return estadoEjemplo(token);
}
