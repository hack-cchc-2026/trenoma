/** Crea la cuenta de Supabase Auth de cada fila de `usuario`, con su mismo id. Uso en db/login/README.md. */
import { createClient } from "@supabase/supabase-js";
import { Token } from "@trenoma/contracts";
import { z } from "zod";

const salir = (mensaje: string): never => {
  console.error(mensaje);
  process.exit(1);
};
const variable = (nombre: string): string => process.env[nombre] || salir(`Falta ${nombre} en el .env de la raíz`);

const Usuario = Token.pick({ empresa_id: true, rol: true, nombre: true }).extend({ id: z.uuid(), email: z.string().min(1) });

const supabase = createClient(variable("SUPABASE_URL"), variable("SUPABASE_SECRET_KEY"), {
  auth: { persistSession: false, autoRefreshToken: false },
});
const password = variable("CLAVE_USUARIO");

const { data, error } = await supabase.from("usuario").select("id, email, nombre, empresa_id, rol").eq("activo", true).order("id");
if (error) salir(`No se pudo leer la tabla usuario: ${error.message}`);
if (!data?.length) salir("La tabla usuario está vacía. Carga antes datos/seed.sql");

let fallas = 0;
for (const fila of data!) {
  const usuario = Usuario.safeParse(fila);
  if (!usuario.success) {
    fallas++;
    console.error(`✖ ${fila.email}: ${z.prettifyError(usuario.error)}`);
    continue;
  }
  const { id, email, ...app_metadata } = usuario.data;
  const { data: cuenta } = await supabase.auth.admin.getUserById(id);
  // Si ya existe, se actualizan su empresa y su rol. La clave no se toca: la persona pudo cambiarla.
  const { error } = cuenta.user
    ? await supabase.auth.admin.updateUserById(id, { app_metadata })
    : await supabase.auth.admin.createUser({ id, email, password, email_confirm: true, app_metadata });
  if (error) fallas++;
  console[error ? "error" : "log"](
    error ? `✖ ${email}: ${error.message}` : `✔ ${email} · ${app_metadata.rol} · ${cuenta.user ? "ya existía" : "creada"}`,
  );
}
console.log(`${data!.length - fallas} de ${data!.length} cuentas listas`);
process.exitCode = fallas ? 1 : 0;
