import { bandejaDePantalla } from "@/lib/hallazgos/servidor";
import { exigirSeccion } from "@/lib/sesion";
import { BandejaAprobar } from "./bandeja";

/** 2.4: la jefa de obra aprueba, cambia o rechaza lo que propone el agente. */
export default async function Aprobar({ searchParams }: { searchParams: Promise<{ obra?: string | string[] }> }) {
  const token = await exigirSeccion("/aprobar");
  const { obra } = await searchParams;
  return <BandejaAprobar {...await bandejaDePantalla(token, obra)} />;
}
