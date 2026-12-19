import { Refrescar } from "@/components/refrescar";
import { indicadoresDePantalla } from "@/lib/indicadores/servidor";
import { exigirSeccion } from "@/lib/sesion";
import { PantallaIndicadores } from "./pantalla";

/** 3.6: hallazgos por color del semáforo, por zona, tiempo de cierre y cumplimiento del nivel de servicio. */
export default async function IndicadoresObra({ searchParams }: { searchParams: Promise<{ obra?: string | string[]; ejemplo?: string }> }) {
  const token = await exigirSeccion("/indicadores");
  const { obra, ejemplo } = await searchParams;
  return (
    <>
      <Refrescar cadaMs={60_000} />
      <PantallaIndicadores {...await indicadoresDePantalla(token, obra, ejemplo)} />
    </>
  );
}
