import { API } from "@trenoma/contracts";
import { SinObra } from "@/components/sin-obra";
import { vivoDePantalla } from "@/lib/agente/servidor";
import { faltaObra, obraActual } from "@/lib/obra";
import { exigirSeccion } from "@/lib/sesion";
import { PantallaReportar } from "./pantalla";

export default async function Reportar({ searchParams }: PageProps<"/reportar">) {
  const token = await exigirSeccion("/reportar");
  const falta = await faltaObra(token);
  if (falta) return <SinObra seccion="Reportar" falta={falta} />;
  // La obra de la persona (la primera de su empresa, o la de ?obra= si es suya).
  const pedida = (await searchParams).obra;
  const [obra, vivo] = await Promise.all([obraActual(pedida), vivoDePantalla(pedida)]);
  return (
    <PantallaReportar
      nombre={token.nombre.split(" ")[0]!}
      obraId={obra?.id ?? null}
      persona={token.sub}
      // 3.28: lo que hace el agente por su cuenta va junto al chat.
      agente={{
        vivo,
        ahora: new Date().toISOString(),
        puedeDecidir: API.decidirEncargo.roles.includes(token.rol),
        puedeMarcar: API.marcarAsistencia.roles.includes(token.rol),
      }}
    />
  );
}
