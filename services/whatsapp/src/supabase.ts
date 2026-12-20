import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { Rol, Token } from "@trenoma/contracts";

/** Sesión real de Supabase Auth de una persona: el agente la valida igual que la de la app. */
export interface Sesion {
  jwt: string;
  token: Token;
}

export interface Foto {
  mediaType: "image/jpeg" | "image/png" | "image/webp";
  datos: Buffer;
}

/** Una persona de la empresa, leída con el token de quien pregunta (RLS: solo su empresa). */
export interface UsuarioEmpresa {
  id: string;
  nombre: string;
  rol: Rol;
  email: string;
}

/** Lo que el puente necesita de Supabase. En pruebas se reemplaza. */
export interface Supabase {
  /** Las personas de la empresa de ese token, leídas como esa persona. */
  usuarios(jwt: string): Promise<UsuarioEmpresa[]>;
  /** Sesión de la persona con ese correo. Lanza `SinCuenta` si no tiene cuenta, empresa o rol; otro error si falla la red. */
  sesion(correo: string): Promise<Sesion>;
  /** La obra más antigua que la persona puede ver (las reglas RLS filtran por su empresa), como la primera de la web. */
  obraPorDefecto(sesion: Sesion): Promise<string | null>;
  /** Nombre de la obra, para decirle a la persona dónde quedó su reporte. Opcional. */
  nombreObra?(sesion: Sesion, obra_id: string): Promise<string | null>;
  /** Sube la foto a Storage con la sesión de la persona y devuelve su ruta, o null si no se pudo. */
  subirFoto(sesion: Sesion, obra_id: string, foto: Foto): Promise<string | null>;
  /** Número compartido de Kapso: empresas con un trabajador de ese teléfono (solo los ids). Opcional. */
  empresasDeTrabajador?(telefono: string): Promise<string[]>;
}

const EXTENSION = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as const;
const MARGEN_S = 120;
const opcionesAuth = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };

/** La persona no tiene cuenta, empresa o rol: no es una falla de red, hay que arreglar la cuenta. */
export class SinCuenta extends Error {}

interface Guardada extends Sesion {
  refresh: string;
}

/** Lee `app_metadata` del JWT (ya firmado por Supabase) para saber la empresa y el rol. */
function tokenDe(jwt: string): Token {
  const payload = JSON.parse(Buffer.from(jwt.split(".")[1] ?? "", "base64url").toString("utf8")) as Record<string, unknown>;
  const datos = payload.app_metadata as Record<string, unknown> | undefined;
  const token = Token.safeParse({ sub: payload.sub, exp: payload.exp, nombre: datos?.nombre, empresa_id: datos?.empresa_id, rol: datos?.rol });
  if (!token.success) throw new SinCuenta("La cuenta no tiene empresa o rol asignado (app_metadata)");
  return token.data;
}

/**
 * Supabase real.
 *
 * La llave secreta se usa para dos cosas: pedirle a Supabase Auth un enlace de acceso
 * (`generateLink`, no manda correo) y canjearlo de inmediato por la sesión de esa persona; y, en el número
 * compartido de Kapso, saber en qué empresa está inscrito un teléfono (solo `empresa_id`, nada de la obra).
 * Desde ahí todo va con el token de la persona: el agente lo valida con las claves públicas
 * y la base aplica RLS por su empresa. La llave secreta nunca toca las consultas del agente.
 */
export function crearSupabase(opciones: {
  url: string;
  llaveSecreta: string;
  llavePublica?: string;
  bucket?: string;
  /** Para pruebas. */
  fetch?: typeof fetch;
}): Supabase {
  const base = { ...opcionesAuth, ...(opciones.fetch ? { global: { fetch: opciones.fetch } } : {}) };
  const admin = createClient(opciones.url, opciones.llaveSecreta, base);
  const bucket = opciones.bucket || "fotos";
  const cache = new Map<string, Guardada>();
  const pendientes = new Map<string, Promise<Sesion>>();

  async function nueva(correo: string): Promise<Guardada> {
    const enlace = await admin.auth.admin.generateLink({ type: "magiclink", email: correo });
    const hash = enlace.data?.properties?.hashed_token;
    // Un 4xx de Auth es que la cuenta no existe o no sirve; lo demás (red, 5xx) es pasajero.
    const status = (enlace.error as { status?: number } | null)?.status ?? 0;
    if (!enlace.error && !hash) throw new SinCuenta(`No hay cuenta de Supabase Auth para ${correo}: sin enlace`);
    if (enlace.error && status >= 400 && status < 500) throw new SinCuenta(`No hay cuenta de Supabase Auth para ${correo}: ${enlace.error.message}`);
    if (enlace.error || !hash) throw new Error(`No hay cuenta de Supabase Auth para ${correo}: ${enlace.error?.message ?? "sin enlace"}`);
    const canje = createClient(opciones.url, opciones.llavePublica || opciones.llaveSecreta, base);
    const { data, error } = await canje.auth.verifyOtp({ token_hash: hash, type: "email" });
    if (error || !data.session) throw new Error(`No se pudo iniciar la sesión de ${correo}: ${error?.message ?? "sin sesión"}`);
    return { jwt: data.session.access_token, refresh: data.session.refresh_token, token: tokenDe(data.session.access_token) };
  }

  async function renovar(previa: Guardada): Promise<Guardada | null> {
    const cliente = createClient(opciones.url, opciones.llavePublica || opciones.llaveSecreta, base);
    const { data } = await cliente.auth.refreshSession({ refresh_token: previa.refresh });
    if (!data.session) return null;
    return { jwt: data.session.access_token, refresh: data.session.refresh_token, token: tokenDe(data.session.access_token) };
  }

  async function obtener(correo: string): Promise<Sesion> {
    const previa = cache.get(correo);
    if (previa && previa.token.exp - MARGEN_S > Date.now() / 1000) return previa;
    const lista = (previa && (await renovar(previa).catch(() => null))) || (await nueva(correo));
    cache.set(correo, lista);
    return lista;
  }

  /** Cliente que habla como la persona: llave pública y su token. */
  const comoPersona = (sesion: Pick<Sesion, "jwt">): SupabaseClient =>
    createClient(opciones.url, opciones.llavePublica!, { ...base, global: { ...base.global, headers: { Authorization: `Bearer ${sesion.jwt}` } } });

  return {
    async empresasDeTrabajador(telefono) {
      const digitos = telefono.replace(/\D/g, "");
      if (digitos.length < 8) return [];
      // El teléfono se guarda con espacios ("+56 9 1234 5678"): se acota por los 4 últimos y se compara en dígitos.
      const { data, error } = await admin.from("trabajador").select("empresa_id, telefono").ilike("telefono", `%${digitos.slice(-4)}`).limit(200);
      if (error) throw new Error(`no se pudo leer los trabajadores: ${error.message}`);
      return [...new Set((data ?? []).filter((t) => String(t.telefono ?? "").replace(/\D/g, "") === digitos).map((t) => String(t.empresa_id)))];
    },

    async usuarios(jwt) {
      if (!opciones.llavePublica) throw new Error("Falta SUPABASE_PUBLISHABLE_KEY para leer las personas de la empresa");
      const { data, error } = await comoPersona({ jwt }).from("usuario").select("id, nombre, rol, email").order("nombre");
      if (error) throw new Error(`No se pudo leer la tabla usuario: ${error.message}`);
      return (data ?? []) as UsuarioEmpresa[];
    },

    sesion(correo) {
      // Dos mensajes seguidos de la misma persona comparten el mismo inicio de sesión.
      let p = pendientes.get(correo);
      if (!p) {
        p = obtener(correo).finally(() => pendientes.delete(correo));
        pendientes.set(correo, p);
      }
      return p;
    },

    async obraPorDefecto(sesion) {
      if (!opciones.llavePublica) return null;
      const { data, error } = await comoPersona(sesion).from("obra").select("id").order("creado_en").order("nombre").limit(1);
      if (error) console.error("[whatsapp] no se pudo leer la obra:", error.message);
      return (data?.[0]?.id as string | undefined) ?? null;
    },

    async nombreObra(sesion, obra_id) {
      if (!opciones.llavePublica) return null;
      const { data } = await comoPersona(sesion).from("obra").select("nombre").eq("id", obra_id).maybeSingle();
      return (data?.nombre as string | undefined) ?? null;
    },

    async subirFoto(sesion, obra_id, foto) {
      if (!opciones.llavePublica) return null;
      // Misma carpeta que usa la app: parte por la empresa del token para que las reglas del bucket filtren.
      const ruta = `${sesion.token.empresa_id}/${obra_id}/${randomUUID()}.${EXTENSION[foto.mediaType]}`;
      const { error } = await comoPersona(sesion).storage.from(bucket).upload(ruta, foto.datos, { contentType: foto.mediaType, upsert: false });
      if (error) {
        console.error(`[whatsapp] no se pudo subir la foto al bucket "${bucket}":`, error.message);
        return null;
      }
      return ruta;
    },
  };
}
