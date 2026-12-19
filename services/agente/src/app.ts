import { API, type ErrorApi, type Hallazgo, type Rol, type Token } from "@trenoma/contracts";
import { ErrorSesion } from "@trenoma/login";
import { createUIMessageStream, createUIMessageStreamResponse, InvalidToolInputError, NoSuchToolError, toUIMessageStream, type LanguageModel, type UIMessage } from "ai";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { prepararAgente } from "./agente.ts";
import type { Base } from "./base.ts";
import { ErrorAgente, ErrorHerramienta } from "./errores.ts";
import { decidir, listarHallazgos, listarRegistro, pausarAgente, verAgente } from "./hallazgos.ts";

const LIMITE_BYTES = 10 * 1024 * 1024;
const TIEMPO_MAXIMO_MS = 120_000;

/** Lo que entrega `crearAutorizador` de @trenoma/login. En pruebas se reemplaza. */
export type Autorizar = (authorization: string | null | undefined, roles: readonly Rol[]) => Promise<Token>;

/** El chat recibe cada hallazgo propuesto como una parte `data-hallazgo`, además del texto. */
export type MensajeAgente = UIMessage<unknown, { hallazgo: Hallazgo }>;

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

export interface OpcionesApp {
  autorizar: Autorizar;
  base: Base;
  modelo: LanguageModel;
}

export function crearApp({ autorizar, base, modelo }: OpcionesApp) {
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

    // Se prepara antes de abrir el stream, para poder responder 404 o 409.
    let mostrar: (hallazgo: Hallazgo) => void = () => {};
    const { agente, mensajes } = await prepararAgente({
      modelo,
      base,
      alcance: { token, obra_id: entrada.data.obra_id },
      mensajes: entrada.data.messages,
      alProponer: (h) => mostrar(h),
    });
    const onError = (e: unknown) => {
      if (e instanceof ErrorHerramienta) return e.message;
      // El SDK le manda el detalle al modelo, que puede corregirse. No es una falla del servicio.
      if (InvalidToolInputError.isInstance(e) || NoSuchToolError.isInstance(e)) {
        console.warn(`El modelo llamó mal a ${e.toolName}`);
        return "El agente usó mal una herramienta y va a intentar de nuevo";
      }
      console.error(e);
      return "El agente tuvo una falla. Intenta de nuevo";
    };
    return createUIMessageStreamResponse({
      stream: createUIMessageStream<MensajeAgente>({
        onError,
        execute: async ({ writer }) => {
          mostrar = (data) => writer.write({ type: "data-hallazgo", id: data.id, data });
          const { stream } = await agente.stream({ messages: mensajes, abortSignal: c.req.raw.signal, timeout: TIEMPO_MAXIMO_MS });
          writer.merge(toUIMessageStream({ stream, onError }));
        },
      }),
    });
  });

  const sesion = (c: Context, roles: readonly Rol[]) => autorizar(c.req.header("authorization"), roles);

  for (const [{ ruta, roles, entrada }, responder] of [
    [API.listarHallazgos, listarHallazgos],
    [API.listarRegistro, listarRegistro],
    [API.verAgente, verAgente],
  ] as const) {
    app.get(ruta, async (c) => {
      const token = await sesion(c, roles);
      const { data } = entrada.safeParse(c.req.query());
      if (!data) return fallar(c, "entrada_invalida", "Falta la obra");
      return c.json(await responder(base, { token, obra_id: data.obra_id }));
    });
  }

  app.post(API.decidir.ruta, async (c) => {
    const token = await sesion(c, API.decidir.roles);
    const { data } = API.decidir.entrada.safeParse(await c.req.json().catch(() => null));
    if (!data) return fallar(c, "entrada_invalida", "Revisa la decisión. Cambiar y rechazar piden un motivo");
    return c.json(await decidir(base, token, c.req.param("id")!, data));
  });

  app.put(API.pausarAgente.ruta, async (c) => {
    const token = await sesion(c, API.pausarAgente.roles);
    const { data } = API.pausarAgente.entrada.safeParse(await c.req.json().catch(() => null));
    if (!data) return fallar(c, "entrada_invalida", "Falta la obra o si el agente queda activo");
    return c.json(await pausarAgente(base, token, data));
  });

  app.notFound((c) => fallar(c, "no_existe", "Esa ruta no existe"));

  app.onError((e, c) => {
    if (e instanceof ErrorSesion) return c.json(e.cuerpo, e.status);
    if (e instanceof ErrorAgente) return fallar(c, e.codigo, e.message);
    console.error(e);
    return fallar(c, "interno", "El agente tuvo una falla. Intenta de nuevo");
  });

  return app;
}
