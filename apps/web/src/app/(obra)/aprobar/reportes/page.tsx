import { paginaAprobar, type PropsPagina } from "@/components/aprobar/pagina";
import { reportesDe } from "@/lib/hallazgos/reportes";
import { conFotosFirmadas } from "@/lib/hallazgos/servidor";
import { PantallaReportes } from "./pantalla";

/** Todo lo que se ha reportado en la obra, en cualquier estado. Solo se mira: se decide en las otras pestañas. */
export default function Reportes(props: PropsPagina) {
  return paginaAprobar(props, async ({ hallazgos, propuestas, vivo, obraId, aviso, error, token }) => {
    const ahora = new Date();
    // Los que esperan decisión, con la misma persona que se ve en Propuestas.
    const vistos = new Map(propuestas.map((p) => [p.hallazgo.id, p.hallazgo]));
    const lista = await conFotosFirmadas(hallazgos.map((h) => vistos.get(h.id) ?? h), token);
    return <PantallaReportes reportes={reportesDe(lista, vivo.vista?.encargos ?? [], ahora)} obraId={obraId} aviso={aviso} error={error} ahora={ahora.toISOString()} />;
  });
}
