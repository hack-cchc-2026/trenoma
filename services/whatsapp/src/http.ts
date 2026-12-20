import { API, EnvioInterno, INTERNO, type ErrorApi, type EstadoWhatsApp, type NumeroWhatsApp, type Rol, type Token } from "@trenoma/contracts";
import { ErrorSesion } from "@trenoma/login";
import { Hono, type Context } from "hono";
import { SinEspacio, type Conexiones } from "./conexiones.ts";
import type { Kapso } from "./kapso.ts";
import type { Contacto } from "./contactos.ts";
import { traeSecreto } from "./interno.ts";
import { NumeroOcupado, type Numeros } from "./numeros.ts";
import type { Supabase, UsuarioEmpresa } from "./supabase.ts";

/** Lo que entrega `crearAutorizador` de @trenoma/login. En pruebas se reemplaza. */
export type Autorizar = (authorization: string | null | undefined, roles: readonly Rol[]) => Promise<Token>;

export interface OpcionesHttp {
  autorizar: Autorizar;
  supabase: Supabase;
  numeros: Numeros;
  /** Los del .env (`WHATSAPP_CONTACTOS`): respaldo para la demo, no se cambian desde la pantalla. */
  fijos: Map<string, Contacto>;
  /** El número vinculado de cada empresa. */
  conexiones: Pick<Conexiones, "estado" | "vincular" | "desvincular" | "enviar">;
  /** `AGENTE_INTERNO_SECRETO`. Sin él, el agente de fondo no puede mandar mensajes. */
  secreto?: string;
  /** Números conectados por Kapso (API oficial). La empresa que tiene uno no usa el QR. */
  kapso?: Pick<Kapso, "webhook" | "vinculo" | "enviar">;
}

const STATUS = { entrada_invalida: 400, sin_sesion: 401, sin_permiso: 403, no_existe: 404, estado_invalido: 409, agente_en_pausa: 409, interno: 500 } as const;
const fallar = (c: Context, codigo: ErrorApi["error"]["codigo"], mensaje: string) => c.json({ error: { codigo, mensaje } } satisfies ErrorApi, STATUS[codigo]);

/**
 * API de Ajustes para el WhatsApp de cada persona: `GET` y `PUT /api/whatsapp` (contratos `API.verWhatsApp`
 * y `API.guardarWhatsApp`). Las personas de la empresa se leen con el token de quien pregunta, así que
 * RLS deja ver y asignar solo a gente de su misma empresa.
 *
 * Y para el número de la empresa, `GET`, `POST` y `DELETE /api/whatsapp/vinculo`, solo para la jefa de obra:
 * la empresa es siempre la del token.
 */
export function crearHttp({ autorizar, supabase, numeros, fijos, conexiones, secreto, kapso }: OpcionesHttp) {
  const app = new Hono();
  const vinculoDe = (empresa_id: string) => kapso?.vinculo(empresa_id) ?? conexiones.estado(empresa_id);
  const correosFijos = () => new Map([...fijos.values()].map((c) => [c.correo, c.telefono]));

  function vista(u: Pick<UsuarioEmpresa, "id" | "nombre" | "rol" | "email">): NumeroWhatsApp {
    const fijo = correosFijos().get(u.email.toLowerCase());
    const guardado = numeros.porUsuario(u.id);
    return {
      usuario: { id: u.id, nombre: u.nombre },
      rol: u.rol,
      telefono: fijo ?? guardado?.telefono ?? null,
      fijo: fijo !== undefined,
      actualizado_por: fijo ? null : (guardado?.actualizado_por ?? null),
      actualizado_en: fijo ? null : (guardado?.actualizado_en ?? null),
    };
  }

  async function estado(token: Token, jwt: string): Promise<EstadoWhatsApp> {
    const usuarios = await supabase.usuarios(jwt);
    const yo = usuarios.find((u) => u.id === token.sub) ?? { id: token.sub, nombre: token.nombre, rol: token.rol, email: "" };
    const { estado: vinculo, numero } = vinculoDe(token.empresa_id);
    return {
      conectado: vinculo === "conectado",
      numero_agente: numero,
      mio: vista(yo),
      equipo: token.rol === "jefa_obra" ? usuarios.map(vista) : null,
    };
  }

  app.get("/salud", (c) => c.json({ ok: true, servicio: "whatsapp" }));

  // Webhook de Kapso: lo firma Kapso, no lleva sesión. Sin Kapso configurado, la ruta no existe.
  app.post("/api/whatsapp/kapso", async (c) => {
    if (!kapso) return fallar(c, "no_existe", "Kapso no está configurado en este servidor");
    const status = await kapso.webhook(await c.req.text(), {
      firma: c.req.header("x-webhook-signature"),
      evento: c.req.header("x-webhook-event"),
      idempotencia: c.req.header("x-idempotency-key"),
    });
    return status === 200 ? c.text("OK") : c.text(status === 401 ? "Firma inválida" : "Cuerpo inválido", status as 400 | 401);
  });

  app.get(API.verWhatsApp.ruta, async (c) => {
    const authorization = c.req.header("authorization");
    const token = await autorizar(authorization, API.verWhatsApp.roles);
    return c.json(await estado(token, authorization!.slice(7)));
  });

  app.put(API.guardarWhatsApp.ruta, async (c) => {
    const authorization = c.req.header("authorization");
    const token = await autorizar(authorization, API.guardarWhatsApp.roles);
    const jwt = authorization!.slice(7);
    const entrada = API.guardarWhatsApp.entrada.safeParse(await c.req.json().catch(() => null));
    if (!entrada.success) return fallar(c, "entrada_invalida", entrada.error.issues[0]?.message ?? "Revisa el número");
    const { telefono } = entrada.data;
    const destino = entrada.data.usuario_id ?? token.sub;

    if (destino !== token.sub && token.rol !== "jefa_obra") {
      return fallar(c, "sin_permiso", "Solo la jefa de obra puede cambiar el WhatsApp de otra persona");
    }
    // Con el token de quien pide: alguien de otra empresa no aparece y queda como "no existe".
    const persona = (await supabase.usuarios(jwt)).find((u) => u.id === destino);
    if (!persona) return fallar(c, "no_existe", "Esa persona no está en tu empresa");
    if (correosFijos().has(persona.email.toLowerCase())) {
      return fallar(c, "estado_invalido", "Ese WhatsApp está fijo en el .env del servidor. Sácalo de ahí para cambiarlo aquí");
    }

    if (telefono === null) {
      numeros.borrar(persona.id);
    } else {
      if (fijos.has(telefono)) return fallar(c, "estado_invalido", "Ese número ya está registrado por otra persona");
      try {
        numeros.guardar({
          telefono,
          usuario_id: persona.id,
          empresa_id: token.empresa_id,
          correo: persona.email.toLowerCase(),
          nombre: persona.nombre,
          actualizado_por: { id: token.sub, nombre: token.nombre },
          actualizado_en: new Date().toISOString(),
        });
      } catch (e) {
        if (!(e instanceof NumeroOcupado)) throw e;
        // El nombre solo si es de la misma empresa: no se revela gente de otras empresas.
        const quien = e.de.empresa_id === token.empresa_id ? `ya es de ${e.de.nombre}` : "ya está registrado por otra persona";
        return fallar(c, "estado_invalido", `Ese número ${quien}`);
      }
    }
    console.log(`[whatsapp] ${token.nombre} ${telefono ? "registró" : "borró"} el WhatsApp de ${persona.nombre}`);
    return c.json(await estado(token, jwt));
  });

  app.get(API.verVinculoWhatsApp.ruta, async (c) => {
    const token = await autorizar(c.req.header("authorization"), API.verVinculoWhatsApp.roles);
    return c.json(vinculoDe(token.empresa_id));
  });

  app.post(API.vincularWhatsApp.ruta, async (c) => {
    const token = await autorizar(c.req.header("authorization"), API.vincularWhatsApp.roles);
    const oficial = kapso?.vinculo(token.empresa_id);
    if (oficial) return c.json(oficial);
    try {
      return c.json(conexiones.vincular(token.empresa_id));
    } catch (e) {
      if (!(e instanceof SinEspacio)) throw e;
      return fallar(c, "estado_invalido", "No queda espacio para vincular otro número en este sitio");
    }
  });

  app.delete(API.desvincularWhatsApp.ruta, async (c) => {
    const token = await autorizar(c.req.header("authorization"), API.desvincularWhatsApp.roles);
    if (kapso?.vinculo(token.empresa_id)) {
      return fallar(c, "estado_invalido", "Este número está conectado por Kapso (API oficial). Se cambia en Kapso, no aquí");
    }
    return c.json(await conexiones.desvincular(token.empresa_id));
  });

  // Solo entre servicios: nginx no publica /interno.
  if (secreto) {
    app.post(INTERNO.enviar, async (c) => {
      if (!traeSecreto(c.req.header("authorization"), secreto)) return fallar(c, "sin_sesion", "Falta la clave interna");
      const { data } = EnvioInterno.safeParse(await c.req.json().catch(() => null));
      if (!data) return fallar(c, "entrada_invalida", "El envío no tiene el formato esperado");
      const guardado = data.usuario_id ? numeros.porUsuario(data.usuario_id) : undefined;
      const telefono =
        data.telefono ?? (data.correo && correosFijos().get(data.correo.toLowerCase())) ?? (guardado?.empresa_id === data.empresa_id ? guardado.telefono : undefined);
      if (!telefono) return c.json({ estado: "sin_whatsapp" });
      try {
        // Si la empresa atiende por Kapso, el aviso sale por la API oficial.
        const oficial = await kapso?.enviar(data.empresa_id, telefono, data.texto, data.imagen);
        const imagen = data.imagen && Buffer.from(data.imagen.datos, "base64");
        return c.json({ estado: oficial ?? (await conexiones.enviar(data.empresa_id, telefono, data.texto, imagen)) });
      } catch (e) {
        console.warn(`[whatsapp] no salió un mensaje del agente: ${(e as Error).message}`);
        return c.json({ error: { codigo: "interno", mensaje: "WhatsApp no está conectado ahora" } } satisfies ErrorApi, 503);
      }
    });
  }

  app.notFound((c) => fallar(c, "no_existe", "Esa ruta no existe"));
  app.onError((e, c) => {
    if (e instanceof ErrorSesion) return c.json(e.cuerpo, e.status);
    console.error("[whatsapp]", e);
    return fallar(c, "interno", "El servicio de WhatsApp tuvo una falla. Intenta de nuevo");
  });
  return app;
}

/**
 * Busca al dueño de un teléfono entre la gente de una empresa: primero el .env (respaldo de la demo, su empresa
 * la revisa el puente al abrir la sesión), después lo registrado en Ajustes.
 */
export function buscadorDe(fijos: Map<string, Contacto>, numeros: Numeros, empresa_id: string) {
  return (telefono: string): Contacto | undefined => {
    const fijo = fijos.get(telefono);
    if (fijo) return fijo;
    const guardado = numeros.porTelefono(telefono);
    if (guardado?.empresa_id !== empresa_id) return undefined;
    return { telefono, correo: guardado.correo, obra_id: null };
  };
}
