import { serve } from "@hono/node-server";
import { crearAutorizador } from "@trenoma/login";
import { crearApp } from "./app.ts";

const supabaseUrl = process.env.SUPABASE_URL;
if (!supabaseUrl) {
  console.error("Falta SUPABASE_URL en el entorno (.env de la raíz): se usa para verificar el token.");
  process.exit(1);
}

const puerto = Number(process.env.PORT ?? 4003);
const app = crearApp({ autorizar: crearAutorizador(supabaseUrl) });

serve({ fetch: app.fetch, port: puerto }, (info) => {
  console.log(`Servicio de plano escuchando en http://localhost:${info.port}`);
});
