import { serve } from "@hono/node-server";
import { crearAutorizador } from "@trenoma/login";
import { join } from "node:path";
import { almacenEnMemoria, crearApp, planosEnCarpeta } from "./app.ts";
import { dibujosEnCarpeta, dibujosEnMemoria } from "./cad/almacen.ts";
import { cargarSemilla } from "./semilla.ts";

const supabaseUrl = process.env.SUPABASE_URL;
if (!supabaseUrl) {
  console.error("Falta SUPABASE_URL en el entorno (.env de la raíz): se usa para verificar el token.");
  process.exit(1);
}

const puerto = Number(process.env.PORT ?? 4003);
// Planos de las obras: en carpeta si hay PLANOS_DIRECTORIO, o dentro de CAD_DIRECTORIO (mismo volumen del VPS).
const carpetaPlanos = process.env.PLANOS_DIRECTORIO ?? (process.env.CAD_DIRECTORIO ? join(process.env.CAD_DIRECTORIO, "_planos") : undefined);
const almacen = carpetaPlanos ? planosEnCarpeta(carpetaPlanos) : almacenEnMemoria();
console.log(carpetaPlanos ? `Planos de las obras en ${carpetaPlanos}.` : "Planos de las obras en memoria: se pierden al reiniciar.");
// Planos de las obras ficticias de datos/. PLANO_SEMILLA=0 parte sin ninguno.
if (process.env.PLANO_SEMILLA !== "0") {
  const cargados = await cargarSemilla(almacen, new URL("../../../", import.meta.url));
  console.log(`Semilla: ${cargados} planos de datos/ cargados.`);
}
// Planos CAD subidos: en una carpeta si CAD_DIRECTORIO existe (para que no se pierdan al reiniciar), si no en memoria.
const carpetaCad = process.env.CAD_DIRECTORIO;
const dibujos = carpetaCad ? dibujosEnCarpeta(carpetaCad) : dibujosEnMemoria();
console.log(carpetaCad ? `Planos CAD en ${carpetaCad}.` : "Planos CAD en memoria (CAD_DIRECTORIO no está): se pierden al reiniciar.");
// Con AGENTE_INTERNO_SECRETO, el agente puede pedir el plano para mandarlo por WhatsApp (GET /interno/plano).
const app = crearApp({ autorizar: crearAutorizador(supabaseUrl), almacen, dibujos, secreto: process.env.AGENTE_INTERNO_SECRETO || undefined });

serve({ fetch: app.fetch, port: puerto }, (info) => {
  console.log(`Servicio de plano escuchando en http://localhost:${info.port}`);
});
