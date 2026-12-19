import { Vacio } from "@/components/vacio";
import { exigirSeccion } from "@/lib/sesion";

/** Pendiente: tareas 1.2 (2D con capas), 1.7 (3D) y 2.3 (semáforo y lista del día). */
export default async function PlanoObra() {
  await exigirSeccion("/plano");
  return <Vacio titulo="Plano de la obra">Esta obra todavía no tiene plano. Se genera desde la planilla de recintos.</Vacio>;
}
