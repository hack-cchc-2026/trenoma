import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { configSupabase } from "./entorno";

/** Cliente de Supabase para el servidor, con la sesión guardada en cookies. */
export async function crearSupabase() {
  const config = configSupabase();
  if (!config) throw new Error("Faltan SUPABASE_URL y SUPABASE_PUBLISHABLE_KEY en el .env");
  const galletas = await cookies();
  return createServerClient(config.url, config.llave, {
    cookies: {
      getAll: () => galletas.getAll(),
      setAll(nuevas) {
        try {
          for (const { name, value, options } of nuevas) galletas.set(name, value, options);
        } catch {
          // Al dibujar una página no se pueden escribir cookies: las renueva proxy.ts.
        }
      },
    },
  });
}
