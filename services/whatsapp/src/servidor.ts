import { conectarWhatsApp } from "./whatsapp.ts";
import { leerContactos } from "./contactos.ts";
import { crearPuente } from "./puente.ts";
import { crearSupabase } from "./supabase.ts";

function exigir(nombre: string): string {
  const valor = process.env[nombre];
  if (valor) return valor;
  console.error(`Falta ${nombre} en el .env de la raíz. Ver services/whatsapp/README.md`);
  process.exit(1);
}

const contactos = leerContactos(process.env.WHATSAPP_CONTACTOS);
if (contactos.size === 0) console.warn("WHATSAPP_CONTACTOS está vacío: nadie podrá reportar. Ver services/whatsapp/README.md");
if (!process.env.SUPABASE_PUBLISHABLE_KEY) {
  console.warn("Sin SUPABASE_PUBLISHABLE_KEY: las fotos no se guardan en Storage y cada contacto necesita su obra (telefono=correo/obra_id).");
}

const supabase = crearSupabase({
  url: exigir("SUPABASE_URL"),
  llaveSecreta: exigir("SUPABASE_SECRET_KEY"),
  llavePublica: process.env.SUPABASE_PUBLISHABLE_KEY,
  bucket: process.env.FOTOS_BUCKET,
});

// El puente necesita enviar por WhatsApp, y WhatsApp entrega al puente: se cruzan con esta referencia.
let whatsapp: Awaited<ReturnType<typeof conectarWhatsApp>> | null = null;
const puente = crearPuente({
  contactos,
  supabase,
  agenteUrl: process.env.AGENTE_URL || "http://localhost:4002",
  enviar: (telefono, texto) => whatsapp!.enviar(telefono, texto),
  escribiendo: (telefono, activo) => whatsapp!.escribiendo(telefono, activo),
});

whatsapp = await conectarWhatsApp({
  carpeta: process.env.WHATSAPP_SESION || new URL("../.sesion-whatsapp/", import.meta.url).pathname,
  alRecibir: (entrante) => puente.recibir(entrante),
});
console.log(`Puente de WhatsApp en marcha: ${contactos.size} contacto(s), agente en ${process.env.AGENTE_URL || "http://localhost:4002"}`);

for (const senal of ["SIGINT", "SIGTERM"] as const) {
  process.once(senal, async () => {
    const plazo = new Promise((r) => setTimeout(r, 5000));
    await Promise.race([Promise.all([puente.terminar(), whatsapp?.cerrar()]).catch(() => {}), plazo]);
    process.exit(0);
  });
}
