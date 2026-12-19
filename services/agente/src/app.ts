import { API, type ErrorApi, type Rol, type Token } from "@trenoma/contracts";
import { ErrorSesion } from "@trenoma/login";
import { createUIMessageStreamResponse, toUIMessageStream, type LanguageModel } from "ai";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { prepararAgente } from "./agente.ts";
import type { Base } from "./base.ts";
import { ErrorAgente } from "./errores.ts";

const LIMITE_BYTES = 10 * 1024 * 1024;
const TIEMPO_MAXIMO_MS = 120_000;

/** Lo que entrega `crearAutorizador` de @trenoma/login. En pruebas se reemplaza. */
export type Autorizar = (authorization: string | null | undefined, roles: readonly Rol[]) => Promise<Token>;

type Codigo = ErrorApi["error"]["codigo"];
const STATUS = {
  entrada_invalida: 400,
  sin_sesion: 401,
  sin_permiso: 403,
  no_existe: 404,
  estado_invalido: 409,
  agente_en_pausa: 409,
  interno: 500,
} as const satisfies Record<Codigo, number>;

function fallar(c: Context, codigo: Codigo, mensaje: string) {
  return c.json({ error: { codigo, mensaje } } satisfies ErrorApi, STATUS[codigo]);
}

export function crearApp({ autorizar, base, modelo }: { autorizar: Autorizar; base: Base; modelo: LanguageModel }) {
  const app = new Hono();

  app.get("/salud", (c) => c.json({ ok: true, servicio: "agente" }));

  app.use(
    "/api/*",
    bodyLimit({ maxSize: LIMITE_BYTES, onError: (c) => fallar(c, "entrada_invalida", "La foto es muy pesada. Usa una de hasta 7 MB") }),
  );

  app.post(API.chat.ruta, async (c) => {
    const token = await autorizar(c.req.header("authorization"), API.chat.roles);
    const entrada = API.chat.entrada.safeParse(await c.req.json().catch(() => null));
    if (!entrada.success) return fallar(c, "entrada_invalida", "Faltan la obra o los mensajes");

    const { agente, mensajes } = await prepararAgente({
      modelo,
      base,
      alcance: { token, obra_id: entrada.data.obra_id },
      mensajes: entrada.data.messages,
    });
    const { stream } = await agente.stream({ messages: mensajes, abortSignal: c.req.raw.signal, timeout: TIEMPO_MAXIMO_MS });
    return createUIMessageStreamResponse({
      stream: toUIMessageStream({
        stream,
        onError: (e) => {
          console.error(e);
          return "El agente tuvo una falla. Intenta de nuevo";
        },
      }),
    });
  });

  app.onError((e, c) => {
    if (e instanceof ErrorSesion) return c.json(e.cuerpo, e.status);
    if (e instanceof ErrorAgente) return fallar(c, e.codigo, e.message);
    console.error(e);
    return fallar(c, "interno", "El agente tuvo una falla. Intenta de nuevo");
  });

  return app;
}
