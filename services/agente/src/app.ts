import { timingSafeEqual } from "node:crypto";
import { API, INTERNO, RecibidoInterno, type ErrorApi, type Hallazgo, type Rol, type Token } from "@trenoma/contracts";
import { ErrorSesion } from "@trenoma/login";
import { createUIMessageStream, createUIMessageStreamResponse, InvalidToolInputError, NoSuchToolError, toUIMessageStream, type LanguageModel, type UIMessage } from "ai";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { prepararAgente } from "./agente.ts";
import { listarArchivos, verDocumento, type LeerPlanos } from "./archivos.ts";
import type { Base } from "./base.ts";
import { AVISO_SIN_TEXTO, AVISO_SIN_TIEMPO, avisoDelProveedor, esLimite, textoDeCierre } from "./cierre.ts";
import { activarCredencial, anularCredencial, crearCredencial, escanearCredencial, verCredencial } from "./credencial.ts";
import { ErrorAgente, ErrorHerramienta } from "./errores.ts";
import { decidir, listarHallazgos, listarRegistro, pausarAgente, verAgente } from "./hallazgos.ts";
import type { ServicioIA } from "./ia.ts";
import { cambiarAutonomia, decidirEncargo, fotoDeEncargo, marcarAsistencia, verVivo } from "./vivo/encargos.ts";
import { recibirDeTrabajador, responderJefa } from "./vivo/mensajes.ts";
import type { Motor } from "./vivo/motor.ts";

const LIMITE_BYTES = 10 * 1024 * 1024;
const TIEMPO_MAXIMO_MS = 120_000;
/** Si el modelo no empieza a contestar en 30 s, o un paso tarda más de 45 s, se corta y el chat lo dice. */
const PRIMERA_RESPUESTA_MS = 30_000;
const PASO_MS = 45_000;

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
  /** Modelo fijo para todas las empresas (pruebas y evaluaciones). Si hay `ia`, manda `ia`. */
  modelo?: LanguageModel;
  /** Modelo por empresa, con el .env como valor por defecto, y las rutas de Ajustes. */
  ia?: ServicioIA;
  /** El agente de fondo (3.28). Sin él, el agente solo propone cuando le escriben. */
  motor?: Motor;
  /** Lee los planos CAD de PLANO (3.30). Sin él, la lista de archivos viene sin ellos. */
  planos?: LeerPlanos;
  /** Cuánto se espera la respuesta completa del chat. En pruebas es más corto. */
  tiempoMaximoMs?: number;
  /** Cuánto se espera el primer trozo de cada paso del modelo. En pruebas es más corto. */
  primeraRespuestaMs?: number;
  /** Cuánto puede durar cada paso (modelo y herramientas). */
  pasoMs?: number;
  /** Lo comparten el agente y el puente de WhatsApp. Sin él, las rutas internas no existen. */
  secreto?: string;
}

const mismo = (a: string, b: string) => {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
};

export function crearApp({ autorizar, base, modelo, ia, motor, planos, secreto, tiempoMaximoMs = TIEMPO_MAXIMO_MS, primeraRespuestaMs = PRIMERA_RESPUESTA_MS, pasoMs = PASO_MS }: OpcionesApp) {
  const app = new Hono();

  app.get("/salud", (c) => c.json({ ok: true, servicio: "agente" }));

  const limite = bodyLimit({ maxSize: LIMITE_BYTES, onError: (c) => fallar(c, "entrada_invalida", "La foto es muy pesada. Usa una de hasta 7 MB") });
  app.use("/api/*", limite);
  app.use("/interno/*", limite);

  /** Los planos CAD se piden con la misma sesión que trae la petición. */
  const misPlanos = (c: Context, obra_id: string) => {
    const sesion = c.req.header("authorization");
    return planos && sesion ? () => planos(sesion, obra_id) : null;
  };

  app.post(API.chat.ruta, async (c) => {
    const token = await autorizar(c.req.header("authorization"), API.chat.roles);
    const entrada = API.chat.entrada.safeParse(await c.req.json().catch(() => null));
    if (!entrada.success) return fallar(c, "entrada_invalida", "Faltan la obra o los mensajes");
    const elegido = ia ? await ia.modeloPara(token.empresa_id) : (modelo ?? null);
    if (!elegido) return fallar(c, "estado_invalido", "Falta elegir el modelo de IA. La jefa de obra lo configura en Ajustes");

    // Se prepara antes de abrir el stream, para poder responder 404 o 409.
    let mostrar: (hallazgo: Hallazgo) => void = () => {};
    const { agente, mensajes } = await prepararAgente({
      modelo: elegido,
      base,
      alcance: { token, obra_id: entrada.data.obra_id },
      mensajes: entrada.data.messages,
      alProponer: (h) => mostrar(h),
      motor,
      planos: misPlanos(c, entrada.data.obra_id),
      mapa: entrada.data.mapa,
    });
    // Si el proveedor rechaza la llamada (llave, cuota, modelo retirado), la persona lee la causa como respuesta.
    let delProveedor: string | null = null;
    const onError = (e: unknown) => {
      const aviso = avisoDelProveedor(e);
      if (aviso) {
        delProveedor = aviso;
        if (esLimite(e)) console.warn("El modelo de IA llegó a su límite de llamadas (429)");
        else console.warn(`El proveedor de IA rechazó la llamada: ${e instanceof Error ? e.message.slice(0, 200) : String(e)}`);
        return aviso;
      }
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
          let propuestos = 0;
          mostrar = (data) => {
            propuestos++;
            writer.write({ type: "data-hallazgo", id: data.id, data });
          };
          const abortSignal = c.req.raw.signal;
          const timeout = {
            totalMs: tiempoMaximoMs,
            firstChunkMs: Math.min(primeraRespuestaMs, tiempoMaximoMs),
            stepMs: Math.min(pasoMs, tiempoMaximoMs),
          };
          const resultado = await agente.stream({ messages: mensajes, abortSignal, timeout });
          let escribio = false;
          let cortado = false;
          // Se lee en orden, y sin el `finish`, para poder agregar texto si el modelo terminó en blanco.
          for await (const parte of toUIMessageStream<typeof agente.tools, MensajeAgente>({ stream: resultado.stream, onError, sendFinish: false })) {
            if (parte.type === "text-delta" && parte.delta.trim()) escribio = true;
            // Para el navegador, `abort` es que la persona canceló: aquí se acabó el tiempo y hay que decírselo.
            if (parte.type === "abort") {
              cortado = true;
              continue;
            }
            // El chat y WhatsApp no muestran el texto de un error: el límite se cuenta como respuesta, más abajo.
            if (parte.type === "error" && delProveedor) continue;
            writer.write(parte);
          }
          const escribir = (texto: string) => {
            const id = `cierre-${crypto.randomUUID()}`;
            writer.write({ type: "text-start", id });
            writer.write({ type: "text-delta", id, delta: texto });
            writer.write({ type: "text-end", id });
          };
          const pasos = cortado ? null : await Promise.resolve(resultado.steps).catch(() => null);
          if (cortado && !abortSignal.aborted) {
            console.warn(`El modelo no respondió a tiempo (topes: ${JSON.stringify(timeout)})`);
            if (propuestos > 0) escribir(AVISO_SIN_TEXTO.conHallazgo);
            else escribir(escribio ? ` ${AVISO_SIN_TIEMPO}` : AVISO_SIN_TIEMPO);
          }
          if (delProveedor && !pasos?.length && !abortSignal.aborted) {
            escribir(propuestos > 0 ? AVISO_SIN_TEXTO.conHallazgo : delProveedor);
          } else if (pasos && !abortSignal.aborted && !pasos.some((p) => p.text.trim())) {
            const respuesta = await Promise.resolve(resultado.responseMessages).catch(() => []);
            const texto = await textoDeCierre({ modelo: elegido, mensajes: [...mensajes, ...respuesta], tools: agente.tools, propuestos, abortSignal, ...(delProveedor && { siNoContesta: delProveedor }) });
            escribir(texto);
          }
          writer.write({ type: "finish" });
          if (propuestos > 0) motor?.despertar(token.empresa_id, entrada.data.obra_id);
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

  app.get(API.listarArchivos.ruta, async (c) => {
    const token = await sesion(c, API.listarArchivos.roles);
    const { data } = API.listarArchivos.entrada.safeParse(c.req.query());
    if (!data) return fallar(c, "entrada_invalida", "Revisa la obra y los filtros");
    return c.json(await listarArchivos(base, data, token, misPlanos(c, data.obra_id)));
  });

  app.get(API.verDocumento.ruta, async (c) => {
    const token = await sesion(c, API.verDocumento.roles);
    const { data } = API.verDocumento.entrada.safeParse(c.req.query());
    if (!data) return fallar(c, "entrada_invalida", "Falta la obra");
    return c.json(await verDocumento(base, { token, obra_id: data.obra_id }, c.req.param("id")!));
  });

  app.post(API.decidir.ruta, async (c) => {
    const token = await sesion(c, API.decidir.roles);
    const { data } = API.decidir.entrada.safeParse(await c.req.json().catch(() => null));
    if (!data) return fallar(c, "entrada_invalida", "Revisa la decisión. Cambiar y rechazar piden un motivo");
    const hallazgo = await decidir(base, token, c.req.param("id")!, data);
    motor?.despertar(hallazgo.empresa_id, hallazgo.obra_id);
    return c.json(hallazgo);
  });

  app.put(API.pausarAgente.ruta, async (c) => {
    const token = await sesion(c, API.pausarAgente.roles);
    const { data } = API.pausarAgente.entrada.safeParse(await c.req.json().catch(() => null));
    if (!data) return fallar(c, "entrada_invalida", "Falta la obra o si el agente queda activo");
    const estado = await pausarAgente(base, token, data);
    if (estado.activo) motor?.despertar(token.empresa_id, data.obra_id);
    return c.json(estado);
  });

  if (motor) {
    const { verVivo: ver, cambiarAutonomia: autonomia, marcarAsistencia: asistencia, decidirEncargo: decision, fotoEncargo, responderAgente } = API;
    app.get(ver.ruta, async (c) => {
      const token = await sesion(c, ver.roles);
      const { data } = ver.entrada.safeParse(c.req.query());
      if (!data) return fallar(c, "entrada_invalida", "Falta la obra");
      return c.json(await verVivo(base, { token, obra_id: data.obra_id }));
    });
    app.put(autonomia.ruta, async (c) => {
      const token = await sesion(c, autonomia.roles);
      const { data } = autonomia.entrada.safeParse(await c.req.json().catch(() => null));
      if (!data) return fallar(c, "entrada_invalida", "Falta la obra o cuánto hace solo el agente");
      return c.json(await cambiarAutonomia(motor, base, token, data));
    });
    app.post(asistencia.ruta, async (c) => {
      const token = await sesion(c, asistencia.roles);
      const { data } = asistencia.entrada.safeParse(await c.req.json().catch(() => null));
      if (!data) return fallar(c, "entrada_invalida", "Falta la persona o si llegó");
      return c.json(await marcarAsistencia(motor, base, token, data));
    });
    app.post(decision.ruta, async (c) => {
      const token = await sesion(c, decision.roles);
      const { data } = decision.entrada.safeParse(await c.req.json().catch(() => null));
      if (!data) return fallar(c, "entrada_invalida", "Revisa la decisión. Para devolver un trabajo escribe qué falta");
      return c.json(await decidirEncargo(motor, base, token, c.req.param("id")!, data));
    });
    app.get(fotoEncargo.ruta, async (c) => {
      const foto = await fotoDeEncargo(base, await sesion(c, fotoEncargo.roles), c.req.param("id")!);
      return c.body(new Uint8Array(Buffer.from(foto.datos, "base64")), 200, { "Content-Type": foto.tipo, "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff" });
    });
    app.post(responderAgente.ruta, async (c) => {
      const token = await sesion(c, responderAgente.roles);
      const { data } = responderAgente.entrada.safeParse(await c.req.json().catch(() => null));
      if (!data) return fallar(c, "entrada_invalida", "Falta la respuesta");
      return c.json({ respuesta: await responderJefa(motor, base, token, data) });
    });

    // 3.29: credencial del trabajador en la app de teléfono.
    app.post(API.crearCredencial.ruta, async (c) => {
      const token = await sesion(c, API.crearCredencial.roles);
      const { data } = API.crearCredencial.entrada.safeParse(await c.req.json().catch(() => null));
      if (!data) return fallar(c, "entrada_invalida", "Falta la persona");
      return c.json(await crearCredencial(base, token, data.trabajador_id));
    });
    app.delete(API.anularCredencial.ruta, async (c) =>
      c.json(await anularCredencial(base, await sesion(c, API.anularCredencial.roles), c.req.param("trabajador_id")!)),
    );
    app.post(API.activarCredencial.ruta, async (c) => {
      const { data } = API.activarCredencial.entrada.safeParse(await c.req.json().catch(() => null));
      if (!data) return fallar(c, "entrada_invalida", "El código tiene 10 letras y números");
      return c.json(await activarCredencial(base, data.codigo));
    });
    app.get(API.verCredencial.ruta, async (c) => c.json(await verCredencial(base, c.req.header("authorization"))));
    app.post(API.escanearCredencial.ruta, async (c) => {
      const token = await sesion(c, API.escanearCredencial.roles);
      const { data } = API.escanearCredencial.entrada.safeParse(await c.req.json().catch(() => null));
      if (!data) return fallar(c, "entrada_invalida", "No se pudo leer el QR");
      return c.json(await escanearCredencial(motor, base, token, data));
    });

    if (secreto) {
      app.post(INTERNO.recibir, async (c) => {
        if (!mismo(c.req.header("authorization") ?? "", `Bearer ${secreto}`)) return fallar(c, "sin_sesion", "Falta la clave interna");
        const { data } = RecibidoInterno.safeParse(await c.req.json().catch(() => null));
        if (!data) return fallar(c, "entrada_invalida", "El mensaje no tiene el formato esperado");
        const { respuesta, despues } = await recibirDeTrabajador(motor, base, data);
        void despues?.().catch((e) => console.error("[vivo] falla después de un mensaje:", e));
        return c.json({ respuesta });
      });
    }
  }

  if (ia) {
    const { verConfigIA, guardarConfigIA, restaurarConfigIA, probarConfigIA } = API;
    const leerEntrada = async (c: Context) => {
      const r = guardarConfigIA.entrada.safeParse(await c.req.json().catch(() => null));
      return r.success ? { data: r.data } : { error: r.error.issues[0]?.message ?? "Revisa los datos del modelo" };
    };

    app.get(verConfigIA.ruta, async (c) => {
      const token = await sesion(c, verConfigIA.roles);
      return c.json(await ia.ver(token.empresa_id));
    });

    app.put(guardarConfigIA.ruta, async (c) => {
      const token = await sesion(c, guardarConfigIA.roles);
      const { data, error } = await leerEntrada(c);
      if (!data) return fallar(c, "entrada_invalida", error);
      const config = await ia.guardar(token.empresa_id, data, { id: token.sub, nombre: token.nombre });
      console.log(`Modelo de IA de ${token.empresa_id} cambiado por ${token.sub}: ${config.proveedor} ${config.modelo}`);
      return c.json(config);
    });

    app.delete(restaurarConfigIA.ruta, async (c) => {
      const token = await sesion(c, restaurarConfigIA.roles);
      return c.json(await ia.restaurar(token.empresa_id));
    });

    app.post(probarConfigIA.ruta, async (c) => {
      const token = await sesion(c, probarConfigIA.roles);
      const { data, error } = await leerEntrada(c);
      if (!data) return fallar(c, "entrada_invalida", error);
      return c.json(await ia.probar(token.empresa_id, data));
    });
  }

  app.notFound((c) => fallar(c, "no_existe", "Esa ruta no existe"));

  app.onError((e, c) => {
    if (e instanceof ErrorSesion) return c.json(e.cuerpo, e.status);
    if (e instanceof ErrorAgente) return fallar(c, e.codigo, e.message);
    console.error(e);
    return fallar(c, "interno", "El agente tuvo una falla. Intenta de nuevo");
  });

  return app;
}
