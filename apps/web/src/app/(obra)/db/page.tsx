import { archivosDePantalla } from "@/lib/archivos/servidor";
import { exigirSeccion } from "@/lib/sesion";
import { PantallaArchivos } from "./pantalla";

/** Archivos de la empresa en carpetas. La carpeta abierta (`?carpeta=`) la lee la pantalla. */
export default async function ArchivosDb() {
  return <PantallaArchivos {...await archivosDePantalla(await exigirSeccion("/db"))} />;
}
