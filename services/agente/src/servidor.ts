import { serve } from "@hono/node-server";
import { crearAutorizador } from "@trenoma/login";
import { crearApp } from "./app.ts";
import { conectar } from "./base.ts";
import { configDelEnv, crearServicioIA, urlApi } from "./ia.ts";

function exigir(nombre: string): string {
  const valor = process.env[nombre];
  if (valor) return valor;
  console.error(`Falta ${nombre} en el .env de la raíz. Ver services/agente/README.md`);
  process.exit(1);
}

const ia = crearServicioIA();
const defecto = configDelEnv();
console.log(
  defecto
    ? `Modelo por defecto (.env): ${defecto.proveedor} · ${defecto.modelo}${defecto.url ? ` · ${urlApi(defecto)}` : ""}`
    : "Sin modelo en el .env: la jefa de obra debe elegirlo en Ajustes. Ver services/agente/README.md",
);

const app = crearApp({
  autorizar: crearAutorizador(exigir("SUPABASE_URL")),
  base: conectar(exigir("DATABASE_URL")),
  ia,
});

serve({ fetch: app.fetch, port: Number(process.env.PORT ?? 4002) }, (info) => {
  console.log(`Agente escuchando en http://localhost:${info.port}`);
});
