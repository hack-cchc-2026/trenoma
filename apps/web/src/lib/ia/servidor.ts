import "server-only";
import type { ConfigIA, EntradaConfigIA, PruebaIA, Token } from "@trenoma/contracts";
import { urlAgente } from "@/lib/chat/agente";
import { jwtSesion } from "@/lib/chat/sesion-api";
import { modoEjemplo } from "@/lib/entorno";
import { enviarConfigIA, ErrorIA, pedirConfigIA, probarConfigIA, restaurarConfigIA, type PedidoIA } from "./api.ts";
import { normalizarUrl } from "./formulario.ts";

// Modo de ejemplo: no hay agente, así que solo se recuerda la elección en memoria. Ninguna llave se guarda.
const DEFECTO_EJEMPLO: ConfigIA = {
  proveedor: "ollama",
  url: "http://localhost:11434",
  modelo: "qwen3-vl:8b",
  tiene_llave: false,
  origen: "env",
  actualizado_por: null,
  actualizado_en: null,
};
const memoria = ((globalThis as { __iaEjemplo?: Record<string, ConfigIA> }).__iaEjemplo ??= {});

export interface AjustesIA {
  config: ConfigIA | null;
  aviso: string | null;
  error: string | null;
}

async function pedido(): Promise<PedidoIA> {
  const base = urlAgente();
  if (!base) throw new ErrorIA("Falta conectar el agente (AGENTE_URL en el .env) para ver y cambiar el modelo.");
  const token = await jwtSesion();
  if (!token) throw new ErrorIA("Tu sesión venció. Vuelve a entrar.");
  return { base, token };
}

export async function ajustesDePantalla(token: Token): Promise<AjustesIA> {
  if (modoEjemplo()) {
    return {
      config: memoria[token.empresa_id] ?? DEFECTO_EJEMPLO,
      aviso: "Modo de ejemplo: la elección queda en memoria y no se prueba la conexión. Conecta el agente para usarla de verdad.",
      error: null,
    };
  }
  try {
    return { config: await pedirConfigIA(await pedido()), aviso: null, error: null };
  } catch (e) {
    return { config: null, aviso: null, error: e instanceof ErrorIA ? e.message : "No se pudo leer el modelo de IA. Vuelve a intentar." };
  }
}

/** Quien llama ya revisó la sesión y el rol. Lanza ErrorIA si no se puede. */
export async function guardarIA(token: Token, entrada: EntradaConfigIA): Promise<ConfigIA> {
  if (modoEjemplo()) {
    const anterior = memoria[token.empresa_id] ?? DEFECTO_EJEMPLO;
    const url = normalizarUrl(entrada.proveedor, entrada.url ?? "");
    const mismo = anterior.proveedor === entrada.proveedor && anterior.url === url;
    return (memoria[token.empresa_id] = {
      proveedor: entrada.proveedor,
      url,
      modelo: entrada.modelo,
      tiene_llave: !entrada.borrar_llave && (Boolean(entrada.llave) || (mismo && anterior.tiene_llave)),
      origen: "pantalla",
      actualizado_por: { id: token.sub, nombre: token.nombre },
      actualizado_en: new Date().toISOString(),
    });
  }
  return enviarConfigIA(await pedido(), entrada);
}

export async function restaurarIA(token: Token): Promise<ConfigIA> {
  if (modoEjemplo()) {
    delete memoria[token.empresa_id];
    return DEFECTO_EJEMPLO;
  }
  return restaurarConfigIA(await pedido());
}

export async function probarIA(entrada: EntradaConfigIA): Promise<PruebaIA> {
  if (modoEjemplo()) {
    return { ok: false, mensaje: "En modo de ejemplo no hay agente para probar la conexión. Conecta el agente (AGENTE_URL).", herramientas: null, ms: null, modelos: [] };
  }
  return probarConfigIA(await pedido(), entrada);
}
