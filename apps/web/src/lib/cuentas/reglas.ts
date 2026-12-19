import { Rol } from "@trenoma/contracts";
import { z } from "zod";

/** Cuentas, invitaciones y accesos (3.20). Los permisos los pone la base: db/migrations/0008_cuentas.sql. */

const nombre = (que: string) =>
  z.string().trim().min(2, `Escribe ${que}.`).max(80, `${que[0]!.toUpperCase()}${que.slice(1)} puede tener hasta 80 letras.`);

export const CLAVE_MINIMA = 8;

export const EntradaCuenta = z.object({
  correo: z.string().trim().toLowerCase().pipe(z.email("Escribe un correo válido.")),
  clave: z
    .string()
    .min(CLAVE_MINIMA, `La clave necesita al menos ${CLAVE_MINIMA} caracteres.`)
    .max(72, "La clave puede tener hasta 72 caracteres."),
});
export const EntradaNombre = nombre("tu nombre");
export const EntradaEmpresa = nombre("el nombre de tu empresa");

export const EntradaInvitacion = z.strictObject({ para: nombre("para quién es"), rol: Rol, administra: z.boolean() });
export type EntradaInvitacion = z.infer<typeof EntradaInvitacion>;

export const EntradaAcceso = z.strictObject({ id: z.string().min(1), rol: Rol, administra: z.boolean(), activo: z.boolean() });
export type EntradaAcceso = z.infer<typeof EntradaAcceso>;

export interface Persona {
  id: string;
  nombre: string;
  email: string;
  rol: Rol;
  administra: boolean;
  activo: boolean;
}

/** Invitación que todavía no se usa. El código no está: se ve una sola vez, al crearla. */
export interface Pendiente {
  id: string;
  para: string;
  rol: Rol;
  administra: boolean;
  vence_en: string;
}

/** Qué puede hacer cada rol en la obra. Sigue a los roles de `API` en packages/contracts. */
export const PUEDE: Record<Rol, string> = {
  jefa_obra: "Reporta, aprueba, crea proyectos, pausa el agente y elige el modelo de IA.",
  capataz: "Reporta desde terreno y ve el plano y el registro.",
  prevencionista: "Reporta desde terreno y ve el plano y el registro.",
  oficina_tecnica: "Genera planos y ve el registro.",
  administrador_contrato: "Crea proyectos y construcciones, y ve el plano y el registro.",
  bodeguero: "Ve el plano y el registro.",
};

const ERRORES: Record<string, string> = {
  sin_sesion: "Tu sesión venció. Vuelve a entrar.",
  ya_tiene_empresa: "Tu cuenta ya es de una empresa. Si no puedes entrar, pídele a quien administra las cuentas que revise tu acceso.",
  correo_usado: "Ese correo ya está en uso en una empresa.",
  nombre_invalido: "Los nombres necesitan entre 2 y 80 letras.",
  invitacion_invalida: "Esta invitación no sirve: venció, ya se usó o se anuló. Pide un enlace nuevo.",
  muchas_invitaciones: "Hay 50 invitaciones sin usar. Anula algunas antes de crear otra.",
  sin_permiso: "Solo quien administra las cuentas puede hacer esto.",
  no_existe: "Esa persona no es de tu empresa. Recarga la pantalla.",
  falta_administrador: "Tiene que quedar al menos una persona que administre las cuentas. Nombra a otra antes.",
};

/** Mensaje para la persona según el código que levanta la base, o null si es una falla nuestra. */
export const explicarBase = (mensaje: string | undefined): string | null => ERRORES[mensaje?.trim() ?? ""] ?? null;

const REGISTRO: Record<string, string> = {
  user_already_exists: "Ese correo ya tiene cuenta. Entra con tu clave.",
  email_exists: "Ese correo ya tiene cuenta. Entra con tu clave.",
  weak_password: "Esa clave es muy fácil de adivinar. Prueba con una más larga.",
  email_address_invalid: "Ese correo no existe o no recibe mensajes. Revísalo.",
  email_address_not_authorized: "El servidor todavía no puede enviar correos a esa dirección. Avísale a quien administra MODUAR.",
  over_email_send_rate_limit: "Se enviaron muchos correos. Espera unos minutos y vuelve a intentar.",
  over_request_rate_limit: "Hubo muchos intentos. Espera unos minutos y vuelve a intentar.",
  signup_disabled: "El registro está cerrado. Pídele acceso a quien administra MODUAR.",
};

/** Mensaje según el error de Supabase Auth al crear la cuenta. */
export const explicarRegistro = (codigo: string | undefined): string =>
  REGISTRO[codigo ?? ""] ?? "No se pudo crear la cuenta. Revisa la señal y vuelve a intentar.";
