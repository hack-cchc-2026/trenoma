import { API, gestionanProyectos } from "@trenoma/contracts";
import { modoEjemplo } from "@/lib/entorno";
import { obraActual } from "@/lib/obra";
import { carteraDeSesion } from "@/lib/proyectos/servidor";
import { exigirSeccion } from "@/lib/sesion";
import { PantallaProyectos } from "./pantalla";

/** 3.12: proyectos de la empresa, sus construcciones y cuál se está usando. */
export default async function Proyectos() {
  const token = await exigirSeccion("/proyectos");
  const [cartera, actual] = await Promise.all([carteraDeSesion(token), obraActual()]);
  return (
    <PantallaProyectos
      cartera={cartera}
      actualId={actual?.id ?? null}
      puedeGestionar={gestionanProyectos.includes(token.rol)}
      puedeCad={API.planoDesdeCad.roles.includes(token.rol)}
      ejemplo={modoEjemplo()}
    />
  );
}
