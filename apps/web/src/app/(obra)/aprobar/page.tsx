import { paginaAprobar, type PropsPagina } from "@/components/aprobar/pagina";
import { conFotosFirmadas } from "@/lib/hallazgos/servidor";
import { BandejaAprobar } from "./bandeja";

const SIN_VIVO = "No se pudo revisar a quién eligió el agente hoy: la persona que ves es la que propuso al recibir el reporte.";

/** 2.4: la jefa de obra aprueba, cambia o rechaza lo que propone el agente. */
export default function Aprobar(props: PropsPagina) {
  return paginaAprobar(props, async ({ propuestas, reemplazos, cuadrillas, obraId, aviso, error, vivo, token, ver }) => {
    const fotos = await conFotosFirmadas(propuestas.map((p) => p.hallazgo), token);
    return (
      <BandejaAprobar
        propuestas={propuestas.map((p, i) => ({ ...p, hallazgo: fotos[i]! }))}
        reemplazos={reemplazos}
        cuadrillas={cuadrillas}
        obraId={obraId}
        aviso={[aviso, vivo.error && propuestas.length > 0 && SIN_VIVO].filter(Boolean).join(" ") || null}
        error={error}
        inicial={ver}
      />
    );
  });
}
