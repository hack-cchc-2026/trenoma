import { z } from "zod";
import { FechaHora, PersonaRef } from "./comun.ts";

/**
 * De dónde saca el agente su modelo de IA.
 * - gateway: Vercel AI Gateway, con `proveedor/modelo` (por ejemplo `openai/gpt-4.1-mini`).
 * - ollama: Ollama en un PC de la red, sin llave.
 * - openai: cualquier servicio que habla la API de chat de OpenAI (`/v1/chat/completions`):
 *   OpenAI, Groq, OpenRouter, DeepSeek, LM Studio, vLLM… con su URL base y su llave.
 */
export const ProveedorIA = z.enum(["gateway", "ollama", "openai"]);
export type ProveedorIA = z.infer<typeof ProveedorIA>;

/** URL base http o https, sin espacios. */
const UrlIA = z
  .string()
  .trim()
  .max(300)
  .refine((u) => /^https?:\/\/[^\s/]+/i.test(u) && URL.canParse(u), "La URL debe partir con http:// o https://");

/**
 * Configuración de IA de una empresa, tal como se muestra. La llave nunca viaja: solo `tiene_llave`.
 * `origen` dice si la eligió una persona en la pantalla o si sale del .env del servidor.
 */
export const ConfigIA = z.object({
  proveedor: ProveedorIA,
  /** URL base. null en gateway. */
  url: z.string().nullable(),
  modelo: z.string(),
  tiene_llave: z.boolean(),
  origen: z.enum(["pantalla", "env", "sin_configurar"]),
  actualizado_por: PersonaRef.nullable(),
  actualizado_en: FechaHora.nullable(),
});
export type ConfigIA = z.infer<typeof ConfigIA>;

/**
 * Lo que manda la jefa de obra. `llave` vacía u omitida mantiene la guardada, pero solo si no cambian
 * el proveedor ni la URL: una llave nunca se manda a una dirección distinta de la que se guardó con ella.
 */
export const EntradaConfigIA = z
  .strictObject({
    proveedor: ProveedorIA,
    url: UrlIA.optional(),
    modelo: z.string().trim().min(1, "Falta el modelo").max(120),
    llave: z.string().trim().max(500).optional(),
    /** true para guardar sin llave aunque haya una guardada. */
    borrar_llave: z.boolean().optional(),
  })
  .refine((c) => c.proveedor === "gateway" || c.url !== undefined, { message: "Falta la URL", path: ["url"] });
export type EntradaConfigIA = z.infer<typeof EntradaConfigIA>;

/** Resultado de probar una configuración antes de guardarla. */
export const PruebaIA = z.object({
  ok: z.boolean(),
  /** Qué pasó, para mostrar tal cual. */
  mensaje: z.string().min(1),
  /** true si el modelo llamó a una herramienta de prueba. El agente no funciona sin eso. */
  herramientas: z.boolean().nullable(),
  /** Milisegundos de la respuesta de texto. */
  ms: z.number().int().nonnegative().nullable(),
  /** Modelos que lista el servicio (`/models`), si los entrega. */
  modelos: z.array(z.string()),
});
export type PruebaIA = z.infer<typeof PruebaIA>;
