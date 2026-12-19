import { SinObra } from "@/components/sin-obra";
import { bandejaDePantalla } from "@/lib/hallazgos/servidor";
import { faltaObra } from "@/lib/obra";
import { exigirSeccion } from "@/lib/sesion";
import { BandejaAprobar } from "./bandeja";

/** 2.4: la jefa de obra aprueba, cambia o rechaza lo que propone el agente. */
export default async function Aprobar({ searchParams }: { searchParams: Promise<{ obra?: string | string[] }> }) {
  const token = await exigirSeccion("/aprobar");
  const falta = await faltaObra(token);
  if (falta) return <SinObra seccion="Por aprobar" falta={falta} />;
  const { obra } = await searchParams;
  return <BandejaAprobar {...await bandejaDePantalla(token, obra)} />;
}
