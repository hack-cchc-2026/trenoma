import { API } from "@trenoma/contracts";
import { bitacoraDePantalla } from "@/lib/registro/servidor";
import { exigirSeccion } from "@/lib/sesion";
import { PantallaRegistro } from "./pantalla";

/** 2.5: quién hizo qué, cuándo y por qué, y el botón para pausar el agente (solo jefa de obra). */
export default async function RegistroObra({ searchParams }: { searchParams: Promise<{ obra?: string | string[] }> }) {
  const token = await exigirSeccion("/registro");
  const { obra } = await searchParams;
  return <PantallaRegistro {...await bitacoraDePantalla(token, obra)} puedePausar={API.pausarAgente.roles.includes(token.rol)} />;
}
