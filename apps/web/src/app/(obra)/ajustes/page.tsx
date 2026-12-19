import { ajustesDePantalla } from "@/lib/ia/servidor";
import { exigirSeccion } from "@/lib/sesion";
import { PantallaAjustes } from "./pantalla";

/** 3.10: qué modelo de IA usa el agente en la empresa. Solo la jefa de obra. */
export default async function Ajustes() {
  const token = await exigirSeccion("/ajustes");
  return <PantallaAjustes {...await ajustesDePantalla(token)} />;
}
