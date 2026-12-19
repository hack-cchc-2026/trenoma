import "server-only";

/** Datos de Supabase, o null si el proyecto no está configurado en el .env. */
export function configSupabase() {
  const url = process.env.SUPABASE_URL;
  const llave = process.env.SUPABASE_PUBLISHABLE_KEY;
  return url && llave ? { url, llave } : null;
}

/**
 * Modo de ejemplo: se entra eligiendo un rol, sin clave y con datos ficticios.
 * En producción solo se activa a propósito, con MODO_EJEMPLO=1 y sin Supabase.
 */
export function modoEjemplo(): boolean {
  if (configSupabase()) return false;
  return process.env.MODO_EJEMPLO === "1" || process.env.NODE_ENV !== "production";
}
