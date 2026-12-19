/**
 * Qué modelo de IA usa el agente en cada empresa.
 *
 * - Por defecto sale del .env (ver `configDelEnv`).
 * - La jefa de obra puede elegir otro en la pantalla Ajustes de la web. Eso se guarda por empresa en un
 *   archivo JSON del servidor (`IA_CONFIG_ARCHIVO`), fuera del repo y fuera de la base: la llave queda
 *   solo en el servidor y nunca vuelve al navegador.
 */
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { ConfigIA, EntradaConfigIA, PersonaRef, ProveedorIA, PruebaIA } from "@trenoma/contracts";
import { APICallError, createGateway, generateText, tool, type LanguageModel } from "ai";
import { z } from "zod";
import { ErrorAgente } from "./errores.ts";

/** Una configuración completa, con la llave. Solo vive en el servidor. */
export interface Configuracion {
  proveedor: ProveedorIA;
  /** URL base normalizada. null en gateway. */
  url: string | null;
  modelo: string;
  llave: string | null;
}

interface Guardada extends Configuracion {
  actualizado_por: PersonaRef;
  actualizado_en: string;
}

type Entorno = Record<string, string | undefined>;

export const OLLAMA_URL_DEFECTO = "http://localhost:11434";

/**
 * URL base sin barra final. En Ollama, además, sin `/v1`: se agrega al llamar, así sirve escribir
 * `http://192.168.1.20:11434` o `http://192.168.1.20:11434/v1`.
 */
export function normalizarUrl(proveedor: ProveedorIA, url: string | null | undefined): string | null {
  if (proveedor === "gateway") return null;
  let limpia = (url ?? "").trim().replace(/\/+$/, "");
  if (proveedor === "ollama") limpia = limpia.replace(/\/v1$/, "") || OLLAMA_URL_DEFECTO;
  return limpia;
}

/**
 * Con `IA_SITIOS_PERMITIDOS` (dominios separados por comas) solo se acepta https hacia esos dominios. Hace falta
 * donde cualquiera puede registrarse: la URL la escribe la persona y la llama el servidor, que ve su red interna.
 * Sin la variable se acepta cualquiera, como el Ollama de otro PC.
 */
export function sitioPermitido(c: Pick<Configuracion, "proveedor" | "url">, env: Entorno = process.env): boolean {
  const sitios = (env.IA_SITIOS_PERMITIDOS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (sitios.length === 0 || c.proveedor === "gateway") return true;
  if (!c.url || !URL.canParse(c.url)) return false;
  const { protocol, hostname, port } = new URL(c.url);
  return protocol === "https:" && port === "" && sitios.includes(hostname);
}

/** Dirección de la API de chat de OpenAI para ese proveedor. */
export const urlApi = (c: Pick<Configuracion, "proveedor" | "url">) => (c.proveedor === "ollama" ? `${c.url}/v1` : c.url!);

/**
 * Lo que dice el .env. Se elige con `IA_PROVEEDOR`; si no está, gateway cuando hay `MODELO_IA` y
 * Ollama cuando hay `OLLAMA_MODELO`. null si no alcanza para ningún modelo.
 */
export function configDelEnv(env: Entorno = process.env): Configuracion | null {
  const elegido = env.IA_PROVEEDOR?.trim();
  const proveedor: ProveedorIA | null =
    elegido === "gateway" || elegido === "ollama" || elegido === "openai"
      ? elegido
      : env.MODELO_IA
        ? "gateway"
        : env.OLLAMA_MODELO
          ? "ollama"
          : null;
  if (!proveedor) return null;
  const valor = (nombre: string) => env[nombre]?.trim() || null;
  const [url, modelo, llave] = {
    gateway: [null, valor("MODELO_IA"), valor("AI_GATEWAY_API_KEY")],
    ollama: [valor("OLLAMA_URL") ?? OLLAMA_URL_DEFECTO, valor("OLLAMA_MODELO"), null],
    openai: [valor("IA_URL"), valor("IA_MODELO"), valor("IA_API_KEY")],
  }[proveedor];
  if (!modelo || (proveedor === "openai" && !url)) return null;
  return { proveedor, url: normalizarUrl(proveedor, url), modelo, llave };
}

const mismoServicio = (a: Pick<Configuracion, "proveedor" | "url">, b: Pick<Configuracion, "proveedor" | "url">) =>
  a.proveedor === b.proveedor && a.url === b.url;

/**
 * Llave con la que se llama. Si la pantalla no guardó una, sirve la del .env solo si es para el mismo
 * servicio: así una URL nueva nunca recibe la llave de otro.
 */
function llaveEfectiva(c: Configuracion, env: Configuracion | null): string | null {
  if (c.llave) return c.llave;
  return env && mismoServicio(c, env) ? env.llave : null;
}

/** El modelo del AI SDK para una configuración. */
export function crearModelo(c: Configuracion): LanguageModel {
  if (c.proveedor === "gateway") return c.llave ? createGateway({ apiKey: c.llave })(c.modelo) : c.modelo;
  return createOpenAICompatible({ name: c.proveedor, baseURL: urlApi(c), ...(c.llave ? { apiKey: c.llave } : {}) })(c.modelo);
}

/** Mensaje de error sin la llave, corto y en español. */
function explicar(e: unknown, c: Configuracion): string {
  const tapar = (t: string) => (c.llave ? t.split(c.llave).join("***") : t).replace(/\s+/g, " ").slice(0, 240);
  const donde = c.proveedor === "gateway" ? "Vercel AI Gateway" : c.url;
  if (APICallError.isInstance(e)) {
    if (e.statusCode === 401 || e.statusCode === 403) return `${donde} rechazó la llave (${e.statusCode}). Revisa que esté bien copiada.`;
    if (e.statusCode === 404) return `${donde} no encontró el modelo "${c.modelo}" (404). Revisa el nombre${c.proveedor === "ollama" ? ` o descárgalo con: ollama pull ${c.modelo}` : ""}.`;
    if (e.statusCode) return `${donde} respondió ${e.statusCode}: ${tapar(e.message)}`;
  }
  const texto = e instanceof Error ? `${e.message} ${e.cause instanceof Error ? e.cause.message : ""}` : String(e);
  if (/ECONNREFUSED|ENOTFOUND|EHOSTUNREACH|fetch failed|Cannot connect/i.test(texto)) {
    return `No se pudo conectar con ${donde}. Revisa que el servicio esté prendido y que la URL sea la correcta${c.proveedor === "ollama" ? " (si está en otro PC, Ollama debe escuchar en 0.0.0.0)" : ""}.`;
  }
  if (/abort|timeout/i.test(texto)) return `${donde} no respondió a tiempo. Si es Ollama, la primera vez carga el modelo: prueba de nuevo.`;
  return tapar(texto) || "La prueba falló sin decir por qué.";
}

/** Modelos que lista el servicio en `/models`. Vacío si no responde o no lo implementa. */
async function listarModelos(c: Configuracion): Promise<string[]> {
  if (c.proveedor === "gateway") return [];
  const res = await fetch(`${urlApi(c)}/models`, {
    headers: c.llave ? { Authorization: `Bearer ${c.llave}` } : {},
    signal: AbortSignal.timeout(8_000),
  });
  if (res.status === 401 || res.status === 403) {
    throw new APICallError({ message: "llave", url: res.url, requestBodyValues: {}, statusCode: res.status });
  }
  if (!res.ok) return [];
  const cuerpo = z
    .object({ data: z.array(z.object({ id: z.string().max(200) })).max(500) })
    .safeParse(await res.json().catch(() => null));
  return cuerpo.success ? cuerpo.data.data.map((m) => m.id).sort() : [];
}

const TIEMPO_PRUEBA_MS = 90_000;

/** Prueba una configuración: que responda texto y que llame a una herramienta. No guarda nada. */
export async function probarModelo(c: Configuracion, modelo: LanguageModel = crearModelo(c)): Promise<PruebaIA> {
  let modelos: string[] = [];
  try {
    modelos = await listarModelos(c);
  } catch (e) {
    return { ok: false, mensaje: explicar(e, c), herramientas: null, ms: null, modelos };
  }
  const inicio = Date.now();
  try {
    await generateText({ model: modelo, prompt: "Responde solo con la palabra: listo", maxOutputTokens: 200, timeout: TIEMPO_PRUEBA_MS });
  } catch (e) {
    return { ok: false, mensaje: explicar(e, c), herramientas: null, ms: null, modelos };
  }
  const ms = Date.now() - inicio;
  const segundos = (ms / 1000).toLocaleString("es-CL", { maximumFractionDigits: 1 });

  let herramientas = false;
  try {
    const r = await generateText({
      model: modelo,
      tools: { marcar: tool({ description: "Marca una palabra", inputSchema: z.object({ palabra: z.string() }) }) },
      prompt: "Llama a la herramienta marcar con la palabra ok. No escribas nada más.",
      maxOutputTokens: 400,
      timeout: TIEMPO_PRUEBA_MS,
    });
    herramientas = r.toolCalls.length > 0;
  } catch {
    herramientas = false;
  }
  return herramientas
    ? { ok: true, mensaje: `Conectado: respondió en ${segundos} s y usa herramientas. Recuerda que también debe ver fotos.`, herramientas, ms, modelos }
    : {
        ok: false,
        mensaje: `Respondió en ${segundos} s, pero no usó la herramienta de prueba. El agente necesita un modelo con tool calling y visión.`,
        herramientas,
        ms,
        modelos,
      };
}

export interface OpcionesServicioIA {
  /** Ruta del JSON. Por defecto `IA_CONFIG_ARCHIVO` o `services/agente/.config/ia.json`. */
  archivo?: string;
  env?: Entorno;
  ahora?: () => Date;
  /** Para pruebas: arma el modelo sin red. */
  crear?: (c: Configuracion) => LanguageModel;
}

export type ServicioIA = ReturnType<typeof crearServicioIA>;

/** Configuración de IA por empresa. Ninguna función devuelve la llave. */
export function crearServicioIA(opciones: OpcionesServicioIA = {}) {
  const env = opciones.env ?? process.env;
  const archivo = opciones.archivo ?? env.IA_CONFIG_ARCHIVO ?? fileURLToPath(new URL("../.config/ia.json", import.meta.url));
  const ahora = opciones.ahora ?? (() => new Date());
  const crear = opciones.crear ?? crearModelo;
  const defecto = configDelEnv(env);
  // Lo del .env lo puso quien administra el servidor: no pasa por la lista.
  const permitida = (c: Configuracion) => (defecto !== null && mismoServicio(c, defecto)) || sitioPermitido(c, env);

  let datos: Promise<Record<string, Guardada>> | null = null;
  const leer = () =>
    (datos ??= readFile(archivo, "utf8").then(
      (t) => JSON.parse(t) as Record<string, Guardada>,
      (e: NodeJS.ErrnoException): Record<string, Guardada> => {
        if (e.code === "ENOENT") return {};
        throw e;
      },
    ));

  // Las escrituras van de a una, y el archivo se reemplaza entero para no quedar a medias.
  let cola: Promise<unknown> = Promise.resolve();
  const escribir = (cambiar: (todo: Record<string, Guardada>) => void) => {
    const paso = cola.then(async () => {
      const todo = { ...(await leer()) };
      cambiar(todo);
      await mkdir(dirname(archivo), { recursive: true, mode: 0o700 });
      const temporal = `${archivo}.${process.pid}.tmp`;
      await writeFile(temporal, JSON.stringify(todo, null, 2), { mode: 0o600 });
      await rename(temporal, archivo);
      datos = Promise.resolve(todo);
    });
    cola = paso.catch(() => {});
    return paso;
  };

  const vista = (empresa: Guardada | undefined): ConfigIA => {
    if (empresa) {
      return {
        proveedor: empresa.proveedor,
        url: empresa.url,
        modelo: empresa.modelo,
        tiene_llave: llaveEfectiva(empresa, defecto) !== null,
        origen: "pantalla",
        actualizado_por: empresa.actualizado_por,
        actualizado_en: empresa.actualizado_en,
      };
    }
    if (defecto) {
      const { proveedor, url, modelo, llave } = defecto;
      return { proveedor, url, modelo, tiene_llave: llave !== null, origen: "env", actualizado_por: null, actualizado_en: null };
    }
    return { proveedor: "ollama", url: OLLAMA_URL_DEFECTO, modelo: "", tiene_llave: false, origen: "sin_configurar", actualizado_por: null, actualizado_en: null };
  };

  /** La configuración que pide la entrada, resolviendo qué llave queda. */
  const resolver = async (empresa: string, entrada: EntradaConfigIA): Promise<Configuracion> => {
    const proveedor = entrada.proveedor;
    const url = normalizarUrl(proveedor, entrada.url);
    if (!permitida({ proveedor, url, modelo: entrada.modelo, llave: null })) {
      throw new ErrorAgente("entrada_invalida", `Este servidor solo acepta modelos por https en: ${env.IA_SITIOS_PERMITIDOS}`);
    }
    const actual = (await leer())[empresa];
    let llave: string | null = null;
    if (entrada.borrar_llave) llave = null;
    else if (entrada.llave) llave = entrada.llave;
    else if (actual && mismoServicio(actual, { proveedor, url })) llave = actual.llave;
    return { proveedor, url, modelo: entrada.modelo, llave };
  };

  return {
    archivo,
    async ver(empresa: string): Promise<ConfigIA> {
      return vista((await leer())[empresa]);
    },

    async guardar(empresa: string, entrada: EntradaConfigIA, quien: PersonaRef): Promise<ConfigIA> {
      const config = await resolver(empresa, entrada);
      const guardada: Guardada = { ...config, actualizado_por: { id: quien.id, nombre: quien.nombre }, actualizado_en: ahora().toISOString() };
      await escribir((todo) => {
        todo[empresa] = guardada;
      });
      return vista(guardada);
    },

    async restaurar(empresa: string): Promise<ConfigIA> {
      await escribir((todo) => {
        delete todo[empresa];
      });
      return vista(undefined);
    },

    async probar(empresa: string, entrada: EntradaConfigIA): Promise<PruebaIA> {
      const config = await resolver(empresa, entrada);
      const conLlave = { ...config, llave: llaveEfectiva(config, defecto) };
      return probarModelo(conLlave, crear(conLlave));
    },

    /** Modelo para el chat de esa empresa, o null si no hay ninguno configurado. */
    async modeloPara(empresa: string): Promise<LanguageModel | null> {
      const config = (await leer())[empresa] ?? defecto;
      if (!config || !permitida(config)) return null;
      return crear({ proveedor: config.proveedor, url: config.url, modelo: config.modelo, llave: llaveEfectiva(config, defecto) });
    },
  };
}
