"use server";

import { Rol } from "@trenoma/contracts";
import { ErrorSesion } from "@trenoma/login";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { configSupabase, modoEjemplo } from "@/lib/entorno";
import { COOKIE_EJEMPLO, verificar } from "@/lib/sesion";
import { crearSupabase } from "@/lib/supabase";

/** Devuelve el mensaje de error, o redirige si pudo entrar. */
export async function entrar(_previo: string | null, datos: FormData): Promise<string | null> {
  const supabase = await crearSupabase();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: String(datos.get("correo") ?? "").trim(),
    password: String(datos.get("clave") ?? ""),
  });
  if (error) {
    if (error.code === "email_not_confirmed") return "Falta confirmar tu correo. Abre el enlace que te enviamos y vuelve a entrar.";
    return error.code === "invalid_credentials" || error.code === "validation_failed"
      ? "El correo o la clave no coinciden. Revísalos y vuelve a intentar."
      : "No se pudo entrar. Revisa la señal y vuelve a intentar.";
  }
  try {
    await verificar(data.session.access_token);
  } catch (e) {
    if (!(e instanceof ErrorSesion)) throw e;
    // Cuenta sin empresa: falta terminar el registro (por ejemplo, tras confirmar el correo).
    if (e.status === 403) redirect("/crear-cuenta");
    await supabase.auth.signOut({ scope: "local" });
    return "No se pudo entrar. Vuelve a intentar.";
  }
  redirect("/");
}

export async function entrarDeEjemplo(datos: FormData) {
  if (!modoEjemplo()) redirect("/login");
  const rol = Rol.parse(datos.get("rol"));
  (await cookies()).set(COOKIE_EJEMPLO, rol, { httpOnly: true, sameSite: "lax", path: "/" });
  redirect("/");
}

export async function salir() {
  (await cookies()).delete(COOKIE_EJEMPLO);
  if (configSupabase()) await (await crearSupabase()).auth.signOut({ scope: "local" });
  redirect("/login");
}
