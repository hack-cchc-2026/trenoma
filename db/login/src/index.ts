import { Rol, Token, type ErrorApi } from "@trenoma/contracts";
import { createRemoteJWKSet, errors, jwtVerify } from "jose";

/** Falta sesión (401) o el rol no alcanza (403). `cuerpo` es la respuesta JSON del contrato. */
export class ErrorSesion extends Error {
  readonly status: 401 | 403;
  readonly cuerpo: ErrorApi;

  constructor(codigo: "sin_sesion" | "sin_permiso", mensaje: string) {
    super(mensaje);
    this.name = "ErrorSesion";
    this.status = codigo === "sin_sesion" ? 401 : 403;
    this.cuerpo = { error: { codigo, mensaje } };
  }
}

// Fallas al pedir las claves a Supabase: son un problema nuestro, no del token.
const FALLAS_DE_CLAVES = ["ERR_JOSE_GENERIC", "ERR_JWKS_TIMEOUT", "ERR_JWKS_INVALID"];

/**
 * Crea la función que protege las rutas. Se crea una vez al partir el servicio,
 * porque guarda en memoria las claves públicas de Supabase.
 */
export function crearAutorizador(supabaseUrl: string) {
  const issuer = new URL("/auth/v1", supabaseUrl).href;
  const claves = createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`));

  /** Verifica el encabezado `Authorization` y que el rol esté en `roles`. */
  return async function autorizar(authorization: string | null | undefined, roles: readonly Rol[]): Promise<Token> {
    const jwt = /^Bearer (\S+)$/i.exec(authorization ?? "")?.[1];
    if (!jwt) throw new ErrorSesion("sin_sesion", "Inicia sesión para continuar");

    const { payload } = await jwtVerify(jwt, claves, {
      issuer,
      audience: "authenticated",
      algorithms: ["ES256", "RS256"],
      requiredClaims: ["exp", "sub"],
    }).catch((e: unknown) => {
      if (e instanceof errors.JOSEError && !FALLAS_DE_CLAVES.includes(e.code)) {
        throw new ErrorSesion("sin_sesion", "Tu sesión venció o no es válida. Inicia sesión de nuevo");
      }
      throw e;
    });

    // Solo app_metadata: user_metadata lo puede editar el propio usuario.
    const datos = payload.app_metadata as Record<string, unknown> | undefined;
    const token = Token.safeParse({
      sub: payload.sub,
      exp: payload.exp,
      nombre: datos?.nombre,
      empresa_id: datos?.empresa_id,
      rol: datos?.rol,
    });
    if (!token.success) throw new ErrorSesion("sin_permiso", "Tu usuario no tiene empresa o rol asignado");
    if (!roles.includes(token.data.rol)) throw new ErrorSesion("sin_permiso", "Tu rol no puede hacer esto");
    return token.data;
  };
}
