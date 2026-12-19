import { exigirSeccion } from "@/lib/sesion";

/** Archivos de la empresa: se arma cuando estén decididos el lugar donde se guardan y los permisos. */
export default async function ArchivosDb() {
  await exigirSeccion("/db");
  return (
    <p className="rounded-lg border border-dashed border-border-strong p-8 text-center text-muted-foreground">
      Aquí van a estar todos los archivos de la empresa, con su nombre, tipo y peso.
    </p>
  );
}
