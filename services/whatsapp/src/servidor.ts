import { join } from "node:path";
import { serve } from "@hono/node-server";
import { crearAutorizador } from "@trenoma/login";
import { leerContactos } from "./contactos.ts";
import { buscadorDe, crearHttp } from "./http.ts";
import { crearNumeros } from "./numeros.ts";
import { crearPuente } from "./puente.ts";
import { crearSupabase } from "./supabase.ts";
import { conectarWhatsApp } from "./whatsapp.ts";

function exigir(nombre: string): string {
  const valor = process.env[nombre];
  if (valor) return valor;
  console.error(`Falta ${nombre} en el .env de la raíz. Ver services/whatsapp/README.md`);
  process.exit(1);
}

const url = exigir("SUPABASE_URL");
// Fuera de git: la sesión vinculada (credenciales del QR) y los números registrados en Ajustes.
const datos = process.env.WHATSAPP_DATOS || new URL("../.datos-whatsapp/", import.meta.url).pathname;
const fijos = leerContactos(process.env.WHATSAPP_CONTACTOS);
const numeros = crearNumeros(join(datos, "numeros.json"));
if (!process.env.SUPABASE_PUBLISHABLE_KEY) {
  console.warn("Sin SUPABASE_PUBLISHABLE_KEY: Ajustes no puede leer las personas, las fotos no se guardan y cada contacto del .env necesita su obra.");
}

const supabase = crearSupabase({
  url,
  llaveSecreta: exigir("SUPABASE_SECRET_KEY"),
  llavePublica: process.env.SUPABASE_PUBLISHABLE_KEY,
  bucket: process.env.FOTOS_BUCKET,
});

// El puente necesita enviar por WhatsApp, y WhatsApp entrega al puente: se cruzan con esta referencia.
let whatsapp: Awaited<ReturnType<typeof conectarWhatsApp>> | null = null;
const agenteUrl = process.env.AGENTE_URL || "http://localhost:4002";
const puente = crearPuente({
  buscar: buscadorDe(fijos, numeros),
  supabase,
  agenteUrl,
  enviar: (telefono, texto) => whatsapp!.enviar(telefono, texto),
  escribiendo: (telefono, activo) => whatsapp!.escribiendo(telefono, activo),
});

// API de Ajustes (GET y PUT /api/whatsapp): la web la llama desde su servidor con WHATSAPP_URL.
const app = crearHttp({
  autorizar: crearAutorizador(url),
  supabase,
  numeros,
  fijos,
  vinculo: () => whatsapp?.vinculo() ?? { conectado: false, numero: null },
});
const puerto = Number(process.env.PORT ?? 4004);
serve({ fetch: app.fetch, port: puerto }, (info) => console.log(`API de WhatsApp en http://localhost:${info.port}`));

whatsapp = await conectarWhatsApp({ carpeta: join(datos, "sesion"), alRecibir: (entrante) => puente.recibir(entrante) });
console.log(`Puente de WhatsApp en marcha: ${fijos.size} número(s) del .env, ${numeros.deTodos().length} de Ajustes, agente en ${agenteUrl}`);

for (const senal of ["SIGINT", "SIGTERM"] as const) {
  process.once(senal, async () => {
    const plazo = new Promise((r) => setTimeout(r, 5000));
    await Promise.race([Promise.all([puente.terminar(), whatsapp?.cerrar()]).catch(() => {}), plazo]);
    process.exit(0);
  });
}
