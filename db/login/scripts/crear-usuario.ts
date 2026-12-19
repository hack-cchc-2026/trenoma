/** Crea un usuario con empresa y rol. Uso en db/login/README.md. */
import { parseArgs } from "node:util";
import { createClient } from "@supabase/supabase-js";
import { Token } from "@trenoma/contracts";

const salir = (mensaje: string): never => {
  console.error(mensaje);
  process.exit(1);
};
const variable = (nombre: string): string => process.env[nombre] || salir(`Falta ${nombre} en el .env`);

const { values } = parseArgs({
  options: {
    correo: { type: "string" },
    nombre: { type: "string" },
    "empresa-id": { type: "string" },
    rol: { type: "string" },
  },
});
const datos = Token.pick({ nombre: true, empresa_id: true, rol: true }).safeParse({
  nombre: values.nombre,
  empresa_id: values["empresa-id"],
  rol: values.rol,
});
if (!datos.success || !values.correo) {
  const campos = datos.success ? [] : datos.error.issues.map((i) => i.path.join("."));
  if (!values.correo) campos.unshift("correo");
  salir(`Falta o no es válido: ${campos.join(", ")}`);
} else {
  const supabase = createClient(variable("SUPABASE_URL"), variable("SUPABASE_SECRET_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase.auth.admin.createUser({
    email: values.correo,
    password: variable("CLAVE_USUARIO"),
    email_confirm: true,
    app_metadata: datos.data,
  });
  if (error) salir(`No se pudo crear: ${error.message}`);
  else console.log(`Usuario creado: ${data.user.id} · ${datos.data.rol}`);
}
