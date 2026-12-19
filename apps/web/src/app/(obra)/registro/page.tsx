import { API } from "@trenoma/contracts";
import { SinObra } from "@/components/sin-obra";
import { faltaObra } from "@/lib/obra";
import { bitacoraDePantalla } from "@/lib/registro/servidor";
import { exigirSeccion } from "@/lib/sesion";
import { PantallaRegistro } from "./pantalla";

/** 2.5: quién hizo qué, cuándo y por qué, y el botón para pausar el agente (solo jefa de obra). */
export default async function RegistroObra({ searchParams }: { searchParams: Promise<{ obra?: string | string[] }> }) {
  const token = await exigirSeccion("/registro");
  const falta = await faltaObra(token);
  if (falta) return <SinObra seccion="Registro" falta={falta} />;
  const { obra } = await searchParams;
  return <PantallaRegistro {...await bitacoraDePantalla(token, obra)} puedePausar={API.pausarAgente.roles.includes(token.rol)} />;
}
