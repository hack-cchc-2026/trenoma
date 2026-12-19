import { archivosDePantalla } from "@/lib/archivos/servidor";
import { exigirSeccion } from "@/lib/sesion";
import { PantallaArchivos } from "./pantalla";

/** Archivos de la empresa: lo que se sube a mano, las fotos de hallazgos y los planos CAD. */
export default async function ArchivosDb({ searchParams }: { searchParams: Promise<{ trabajador?: string }> }) {
  const token = await exigirSeccion("/db");
  const { trabajador } = await searchParams;
  return <PantallaArchivos {...await archivosDePantalla(token)} trabajadorInicial={typeof trabajador === "string" ? trabajador : null} />;
}
