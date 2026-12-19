import { serve } from "@hono/node-server";
import { crearAutorizador } from "@trenoma/login";
import { almacenEnMemoria, crearApp } from "./app.ts";
import { cargarSemilla } from "./semilla.ts";

const supabaseUrl = process.env.SUPABASE_URL;
if (!supabaseUrl) {
  console.error("Falta SUPABASE_URL en el entorno (.env de la raíz): se usa para verificar el token.");
  process.exit(1);
}

const puerto = Number(process.env.PORT ?? 4003);
const almacen = almacenEnMemoria();
// Planos de las obras ficticias de datos/. PLANO_SEMILLA=0 parte sin ninguno.
if (process.env.PLANO_SEMILLA !== "0") {
  const cargados = await cargarSemilla(almacen, new URL("../../../", import.meta.url));
  console.log(`Semilla: ${cargados} planos de datos/ cargados.`);
}
const app = crearApp({ autorizar: crearAutorizador(supabaseUrl), almacen });

serve({ fetch: app.fetch, port: puerto }, (info) => {
  console.log(`Servicio de plano escuchando en http://localhost:${info.port}`);
});
