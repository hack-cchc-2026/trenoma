"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { EntradaCuenta, EntradaEmpresa, EntradaNombre, explicarRegistro } from "@/lib/cuentas/reglas";
import { COOKIE_INVITACION, ErrorCuenta, unirse } from "@/lib/cuentas/servidor";
import { configSupabase } from "@/lib/entorno";
import { crearSupabase } from "@/lib/supabase";

export type EstadoRegistro = { error: string } | { confirmar: string } | null;

const texto = (datos: FormData, campo: string) => String(datos.get(campo) ?? "");

/** Crea la cuenta y la deja en su empresa. Si ya hay una cuenta abierta sin empresa, solo hace lo segundo. */
export async function crearCuenta(_previo: EstadoRegistro, datos: FormData): Promise<EstadoRegistro> {
  if (!configSupabase()) return { error: "En el modo de ejemplo no se crean cuentas. Entra eligiendo un rol." };
  const codigo = texto(datos, "invitacion");
  const nombre = EntradaNombre.safeParse(texto(datos, "nombre"));
  if (!nombre.success) return { error: nombre.error.issues[0]!.message };
  const empresa = codigo ? null : EntradaEmpresa.safeParse(texto(datos, "empresa"));
  if (empresa && !empresa.success) return { error: empresa.error.issues[0]!.message };

  const supabase = await crearSupabase();
  const { data: abierta } = await supabase.auth.getSession();
  if (!abierta.session) {
    const cuenta = EntradaCuenta.safeParse({ correo: texto(datos, "correo"), clave: texto(datos, "clave") });
    if (!cuenta.success) return { error: cuenta.error.issues[0]!.message };
    const origen = (await headers()).get("origin");
    const { data, error } = await supabase.auth.signUp({
      email: cuenta.data.correo,
      password: cuenta.data.clave,
      options: origen ? { emailRedirectTo: `${origen}/login` } : undefined,
    });
    if (error) {
      console.error("[cuentas] no se pudo crear la cuenta:", error.code);
      return { error: explicarRegistro(error.code) };
    }
    if (!data.session) {
      // Supabase pide confirmar el correo. Al entrar después, sigue donde quedó.
      const galletas = await cookies();
      if (codigo) galletas.set(COOKIE_INVITACION, codigo, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 7 });
      else galletas.delete(COOKIE_INVITACION);
      return { confirmar: cuenta.data.correo };
    }
  }

  try {
    await unirse(nombre.data, empresa?.success ? { empresa: empresa.data, ejemplo: datos.get("ejemplo") === "on" } : { codigo });
  } catch (e) {
    if (e instanceof ErrorCuenta) return { error: e.message };
    throw e;
  }
  (await cookies()).delete(COOKIE_INVITACION);
  // El token anterior no trae la empresa: se pide uno nuevo.
  const { error } = await supabase.auth.refreshSession();
  if (error) redirect("/login");
  redirect(codigo ? "/" : "/proyectos");
}

/** Para entrar con otra cuenta. */
export async function usarOtraCuenta() {
  if (configSupabase()) await (await crearSupabase()).auth.signOut({ scope: "local" });
  redirect("/login");
}
