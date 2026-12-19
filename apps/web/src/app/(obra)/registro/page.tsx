import { Vacio } from "@/components/vacio";
import { exigirSeccion } from "@/lib/sesion";

/** Pendiente: tarea 2.5, registro de acciones. */
export default async function RegistroObra() {
  await exigirSeccion("/registro");
  return <Vacio titulo="Registro">Todavía no hay acciones. Aquí queda quién hizo qué, cuándo y por qué.</Vacio>;
}
