import { redirect } from "next/navigation";
import { administraCuentas, equipoDePantalla } from "@/lib/cuentas/servidor";
import { modoEjemplo } from "@/lib/entorno";
import { exigirSeccion } from "@/lib/sesion";
import { PantallaEquipo } from "./pantalla";

/** 3.20: quien administra invita a su equipo y maneja roles y accesos. Se abre desde Ajustes. */
export default async function Equipo() {
  const token = await exigirSeccion("/ajustes");
  if (!(await administraCuentas(token))) redirect("/ajustes");
  return <PantallaEquipo {...await equipoDePantalla()} yo={token.sub} ejemplo={modoEjemplo()} />;
}
