import { join } from "node:path";
import { serve } from "@hono/node-server";
import { crearAutorizador } from "@trenoma/login";
import { crearConexiones } from "./conexiones.ts";
import { leerContactos } from "./contactos.ts";
import { buscadorDe, crearHttp } from "./http.ts";
import { crearInterno } from "./interno.ts";
import { crearKapso, leerNumerosKapso } from "./kapso.ts";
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
// Fuera de git: la sesión vinculada de cada empresa (credenciales del QR) y los números registrados en Ajustes.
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

const agenteUrl = process.env.AGENTE_URL || "http://localhost:4002";
const secreto = process.env.AGENTE_INTERNO_SECRETO || undefined;
const interno = crearInterno({ agenteUrl, secreto });
if (!secreto) console.warn("Sin AGENTE_INTERNO_SECRETO: el agente no puede escribirles a los trabajadores ni leer sus respuestas.");
const maximo = Number(process.env.WHATSAPP_MAX_NUMEROS) || 10;
const puenteDe = (empresa_id: string, salida: Parameters<Parameters<typeof crearConexiones>[0]["crearReceptor"]>[1]) =>
  crearPuente({
    empresa_id,
    buscar: buscadorDe(fijos, numeros, empresa_id),
    supabase,
    agenteUrl,
    interno,
    enviar: salida.enviar,
    escribiendo: salida.escribiendo,
  });

// Kapso (API oficial de WhatsApp): las empresas de KAPSO_NUMEROS reciben por webhook y responden por la API,
// sin QR ni riesgo de bloqueo. Las demás siguen con el QR de Baileys.
const numerosKapso = leerNumerosKapso(process.env.KAPSO_NUMEROS);
// Número compartido (`*`): la empresa sale de quien escribe. Primero su cuenta (Ajustes), si no, trabajadores.
const empresasDe = async (telefono: string): Promise<string[]> => {
  const guardado = numeros.porTelefono(telefono);
  if (guardado) return [guardado.empresa_id];
  return (await supabase.empresasDeTrabajador?.(telefono)) ?? [];
};
for (const n of numerosKapso.filter((x) => !x.numero)) {
  console.warn(`[kapso] KAPSO_NUMEROS: ${n.id} va sin /569…: Ajustes no podrá mostrar a qué número escribir. Usa ${n.id}=${n.empresa_id}/569XXXXXXXX`);
}
const kapso =
  numerosKapso.length > 0
    ? crearKapso({
        apiKey: exigir("KAPSO_API_KEY"),
        secreto: exigir("KAPSO_WEBHOOK_SECRET"),
        url: process.env.KAPSO_URL,
        numeros: numerosKapso,
        empresasDe,
        crearReceptor: puenteDe,
        archivo: join(datos, "kapso-pendientes.json"),
      })
    : undefined;

// Cada empresa vincula su número en Ajustes y tiene su propio puente, que solo atiende a su gente.
const conexiones = crearConexiones({
  carpeta: join(datos, "sesiones"),
  maximo,
  conectar: conectarWhatsApp,
  crearReceptor: puenteDe,
});

// API de Ajustes (/api/whatsapp y /api/whatsapp/vinculo): la web la llama desde su servidor con WHATSAPP_URL.
const app = crearHttp({ autorizar: crearAutorizador(url), supabase, numeros, fijos, conexiones, secreto, kapso });
const puerto = Number(process.env.PORT ?? 4004);
serve({ fetch: app.fetch, port: puerto }, (info) => console.log(`API de WhatsApp en http://localhost:${info.port}`));

// Una falla suelta en la conexión de una empresa no puede botar la de las demás.
process.on("unhandledRejection", (e) => console.error("[whatsapp] falla sin atender:", e));

const vinculadas = conexiones.iniciar();
if (kapso) console.log(`Kapso: ${numerosKapso.length} número(s) por la API oficial, webhook en /api/whatsapp/kapso`);
void kapso?.iniciar();
console.log(`Puente de WhatsApp en marcha: ${vinculadas} empresa(s) vinculada(s), ${fijos.size} número(s) del .env, ${numeros.deTodos().length} de Ajustes, agente en ${agenteUrl}`);

for (const senal of ["SIGINT", "SIGTERM"] as const) {
  process.once(senal, async () => {
    const plazo = new Promise((r) => setTimeout(r, 5000));
    await Promise.race([Promise.all([conexiones.cerrar().catch(() => {}), kapso?.terminar().catch(() => {})]), plazo]);
    process.exit(0);
  });
}
