/** Reglas del formulario de Ajustes, sin React ni Next. */
import { EntradaConfigIA, type ConfigIA, type ProveedorIA } from "@trenoma/contracts";

export const PROVEEDORES: Record<ProveedorIA, { nombre: string; descripcion: string; url: string; modelo: string }> = {
  openai: {
    nombre: "API compatible con OpenAI",
    descripcion: "OpenAI, Gemini, Groq, OpenRouter, DeepSeek o Xiaomi MiMo: su URL base, el modelo y la llave.",
    url: "https://api.openai.com/v1",
    modelo: "gpt-4.1-mini",
  },
  gateway: {
    nombre: "Vercel AI Gateway",
    descripcion: "Un modelo de la lista de Vercel, como proveedor/modelo.",
    url: "",
    modelo: "openai/gpt-4.1-mini",
  },
};

export const ORDEN_PROVEEDORES: ProveedorIA[] = ["openai", "gateway"];

export interface Formulario {
  proveedor: ProveedorIA;
  url: string;
  modelo: string;
  llave: string;
  borrarLlave: boolean;
}

/** URL como la guarda el agente, para saber si es el mismo servicio. */
export function normalizarUrl(proveedor: ProveedorIA, url: string): string | null {
  if (proveedor === "gateway") return null;
  return url.trim().replace(/\/+$/, "");
}

export function formularioDe(config: ConfigIA): Formulario {
  return { proveedor: config.proveedor, url: config.url ?? "", modelo: config.modelo, llave: "", borrarLlave: false };
}

/** Al cambiar de proveedor, la URL y el modelo parten con un ejemplo si no corresponden al nuevo. */
export function cambiarProveedor(actual: Formulario, proveedor: ProveedorIA, config: ConfigIA): Formulario {
  if (proveedor === config.proveedor) return { ...formularioDe(config), proveedor };
  const ejemplo = PROVEEDORES[proveedor];
  return { proveedor, url: ejemplo.url, modelo: "", llave: actual.llave, borrarLlave: false };
}

/** true si la llave guardada se va a mantener al guardar este formulario. */
export function mantieneLlave(f: Formulario, config: ConfigIA): boolean {
  if (!config.tiene_llave || f.borrarLlave || f.llave.trim()) return false;
  return f.proveedor === config.proveedor && normalizarUrl(f.proveedor, f.url) === config.url;
}

/** Entrada del contrato, o el primer error en palabras simples. */
export function entradaDe(f: Formulario): { entrada: EntradaConfigIA } | { error: string } {
  const r = EntradaConfigIA.safeParse({
    proveedor: f.proveedor,
    modelo: f.modelo,
    ...(f.proveedor === "gateway" ? {} : { url: f.url }),
    ...(f.llave.trim() ? { llave: f.llave } : {}),
    ...(f.borrarLlave ? { borrar_llave: true } : {}),
  });
  return r.success ? { entrada: r.data } : { error: r.error.issues[0]?.message ?? "Revisa los datos del modelo." };
}
