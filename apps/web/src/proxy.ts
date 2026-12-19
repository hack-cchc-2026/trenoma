import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { configSupabase } from "./lib/entorno";

/** Renueva la sesión de Supabase antes de que venza. El permiso lo revisa cada pantalla. */
export async function proxy(request: NextRequest) {
  let respuesta = NextResponse.next({ request });
  const config = configSupabase();
  if (!config) return respuesta;

  const supabase = createServerClient(config.url, config.llave, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(nuevas) {
        for (const { name, value } of nuevas) request.cookies.set(name, value);
        respuesta = NextResponse.next({ request });
        for (const { name, value, options } of nuevas) respuesta.cookies.set(name, value, options);
      },
    },
  });
  await supabase.auth.getSession();
  return respuesta;
}

export const config = { matcher: ["/((?!_next/|favicon.ico).*)"] };
