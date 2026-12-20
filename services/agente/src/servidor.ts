import { serve } from "@hono/node-server";
import { crearAutorizador } from "@trenoma/login";
import { crearApp } from "./app.ts";
import { leerPlanosDe } from "./archivos.ts";
import { conectar } from "./base.ts";
import { configDelEnv, crearServicioIA } from "./ia.ts";
import { crearEnviar } from "./vivo/enviar.ts";
import { crearDibujarPlano, leerPlanoInterno } from "./vivo/plano.ts";
import { crearMotor } from "./vivo/motor.ts";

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
    ? `Modelo por defecto (.env): ${defecto.proveedor} · ${defecto.modelo}${defecto.url ? ` · ${defecto.url}` : ""}`
    : "Sin modelo en el .env: la jefa de obra debe elegirlo en Ajustes. Ver services/agente/README.md",
);

const base = conectar(exigir("DATABASE_URL"));
const secreto = process.env.AGENTE_INTERNO_SECRETO || undefined;
if (!secreto) console.warn("Sin AGENTE_INTERNO_SECRETO: el agente de fondo decide, pero no manda ni recibe WhatsApp de los trabajadores.");
// Con PLANO y la clave interna, el agente manda el plano del recinto por WhatsApp (mandar_plano y el primer aviso de un trabajo).
const leerPlano = process.env.PLANO_URL && secreto ? leerPlanoInterno(process.env.PLANO_URL, secreto) : undefined;
const dibujarPlano = leerPlano && crearDibujarPlano(leerPlano);
const motor = crearMotor({ base, modeloPara: (empresa) => ia.modeloPara(empresa), enviar: crearEnviar(process.env.WHATSAPP_URL || "http://localhost:4004", secreto), dibujarPlano });

const app = crearApp({
  autorizar: crearAutorizador(exigir("SUPABASE_URL")),
  base,
  ia,
  motor,
  planos: process.env.PLANO_URL ? leerPlanosDe(process.env.PLANO_URL) : undefined,
  leerPlano,
  secreto,
});

serve({ fetch: app.fetch, port: Number(process.env.PORT ?? 4002) }, (info) => {
  console.log(`Agente escuchando en http://localhost:${info.port}`);
  motor.iniciar();
});
