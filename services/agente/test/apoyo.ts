import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import type { Rol, Token } from "@trenoma/contracts";
import { ErrorSesion } from "@trenoma/login";
import { APICallError, simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { crearApp } from "../src/app.ts";
import { claims, claimsAgente, ZONA_HORARIA, type Alcance, type Base, type Consultar } from "../src/base.ts";

const sql = (ruta: string) => readFileSync(new URL(`../../../${ruta}`, import.meta.url), "utf8");

/** Datos de una obra en marcha: hallazgos en todos los estados, con su registro (3.17). */
export const DEMO = "datos/demo/obra-en-marcha.sql";

/** Postgres en memoria con el esquema, las reglas RLS y el seed reales, más los archivos que se pidan. */
export async function crearBase(...extra: string[]) {
  const pg = new PGlite();
  const migraciones = readdirSync(new URL("../../../db/migrations/", import.meta.url)).sort().map((f) => `db/migrations/${f}`);
  for (const f of ["db/local/00_supabase.sql", ...migraciones, "datos/seed.sql", ...extra]) await pg.exec(sql(f));

  const conexion = (conRls: boolean): Base => {
    const correr = <T>(datos: string, hacer: (consultar: Consultar) => Promise<T>) =>
      pg.transaction(async (tx) => {
        await tx.query("select set_config('request.jwt.claims', $1, true), set_config('timezone', $2, true)", [datos, ZONA_HORARIA]);
        if (conRls) await tx.exec("set local role authenticated");
        return hacer(async (texto, valores = []) => (await tx.query(texto, valores)).rows as never);
      });
    return {
      comoUsuario: (token, hacer, actor) => correr(claims(token, actor), hacer),
      comoAgente: (empresa_id, hacer) => correr(claimsAgente(empresa_id), hacer),
    };
  };
  return { pg, base: conexion(true), sinRls: conexion(false) };
}

const alcance = (letra: string, usuario: number, nombre: string, rol: Rol): Alcance => {
  const id = (n: number) => `${letra.repeat(8)}-0000-4000-8000-${String(n).padStart(12, "0")}`;
  return { token: { sub: id(usuario), nombre, empresa_id: id(1), rol, exp: 9_999_999_999 }, obra_id: id(2) };
};
/** Ids del seed. */
export const andes = alcance("a", 102, "Pedro Soto", "capataz");
export const biobio = alcance("b", 102, "Luis Espinoza", "capataz");
export const jefa = alcance("a", 101, "Carla Muñoz", "jefa_obra");
export const jefaBiobio = alcance("b", 101, "Rosa Contreras", "jefa_obra");
export const bodeguero = alcance("a", 106, "Raúl Cortés", "bodeguero");

type Paso = string | { herramienta: string; entrada: unknown }[];

/** Modelo simulado: responde estos pasos en orden, texto o llamadas a herramientas. "" responde en blanco. */
export function modeloCon(...pasos: Paso[]) {
  const usage = {
    inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
    outputTokens: { total: 1, text: 1, reasoning: undefined },
  };
  let n = 0;
  return new MockLanguageModelV4({
    doStream: async () => {
      const paso = pasos[Math.min(n++, pasos.length - 1)]!;
      // "" es un paso que termina sin texto ni herramientas, como hacen a veces Gemini y los modelos locales.
      const partes =
        paso === ""
          ? []
          : typeof paso === "string"
          ? [
              { type: "text-start" as const, id: "t" },
              { type: "text-delta" as const, id: "t", delta: paso },
              { type: "text-end" as const, id: "t" },
            ]
          : paso.map((p, i) => ({
              type: "tool-call" as const,
              toolCallId: `${n}-${i}`,
              toolName: p.herramienta,
              input: JSON.stringify(p.entrada),
            }));
      const unified = typeof paso === "string" ? ("stop" as const) : ("tool-calls" as const);
      return {
        stream: simulateReadableStream({
          chunks: [...partes, { type: "finish" as const, finishReason: { unified, raw: undefined }, usage }],
        }),
      };
    },
  });
}

/** Modelo que responde estos pasos y después no contesta nunca, como Gemini cuando está saturado. */
export function modeloPegado(...pasos: Paso[]) {
  const antes = modeloCon(...pasos);
  let n = 0;
  return new MockLanguageModelV4({
    doStream: (opciones) =>
      n++ < pasos.length
        ? antes.doStream(opciones)
        : new Promise((_, rechazar) => opciones.abortSignal?.addEventListener("abort", () => rechazar(opciones.abortSignal!.reason))),
  });
}

/** Modelo que abre la respuesta pero nunca manda el primer trozo, como un proveedor saturado que deja la conexión colgada. */
export function modeloMudo() {
  return new MockLanguageModelV4({
    doStream: async () => ({ stream: new ReadableStream({ start() {} }) }),
  });
}

/** Modelo que responde estos pasos y después devuelve 429, como el plan gratuito de Gemini al pasar las 15 llamadas por minuto. */
export function modeloLimitado(...pasos: Paso[]) {
  return modeloConError(429, ...pasos);
}

/** Modelo que responde estos pasos y después el proveedor responde con ese código (401 llave vencida, 404 modelo retirado…). */
export function modeloConError(statusCode: number, ...pasos: Paso[]) {
  const antes = modeloCon(...pasos);
  let n = 0;
  return new MockLanguageModelV4({
    doStream: async (opciones) => {
      if (n++ < pasos.length) return antes.doStream(opciones);
      throw new APICallError({ message: `Error ${statusCode}`, url: "https://modelo.example", requestBodyValues: {}, statusCode, isRetryable: false });
    },
  });
}

export const dice = (text: string, role = "user") => ({ id: "m", role, parts: [{ type: "text", text }] });

/** La app con la sesión de `quien` ya iniciada. */
export const appDe = (base: Base, quien: Alcance, modelo = modeloCon("listo"), tiempoMaximoMs?: number, primeraRespuestaMs?: number) =>
  crearApp({
    base,
    modelo,
    tiempoMaximoMs,
    primeraRespuestaMs,
    autorizar: async (_, roles) => {
      if (!roles.includes(quien.token.rol)) throw new ErrorSesion("sin_permiso", "Tu rol no puede hacer esto");
      return quien.token as Token;
    },
  });

/** Envía un mensaje por la ruta del chat, como lo hace la app. */
export async function chatear(
  base: Base,
  modelo: MockLanguageModelV4,
  quien: Alcance,
  messages: unknown[],
  obra_id = quien.obra_id,
  tiempoMaximoMs?: number,
) {
  const r = await appDe(base, quien, modelo, tiempoMaximoMs).request("/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ obra_id, messages }),
  });
  return { status: r.status, texto: await r.text() };
}
