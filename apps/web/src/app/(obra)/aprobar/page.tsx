import { Vacio } from "@/components/vacio";
import { exigirSeccion } from "@/lib/sesion";

/** Pendiente: tarea 2.4, aprobar, cambiar o rechazar. */
export default async function Aprobar() {
  await exigirSeccion("/aprobar");
  return <Vacio titulo="Por aprobar">No hay propuestas del agente por revisar. Aparecen aquí cuando alguien reporta desde terreno.</Vacio>;
}
