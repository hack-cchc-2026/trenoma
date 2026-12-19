import { paginaAprobar, type PropsPagina } from "@/components/aprobar/pagina";
import { archivosDePantalla } from "@/lib/archivos/servidor";
import { obraActual } from "@/lib/obra";
import { PantallaArchivosObra } from "./pantalla";

/** Archivos de esta obra y los que valen para toda la empresa. Solo se miran: subir, editar y compartir es en DB. */
export default function ArchivosObra(props: PropsPagina) {
  return paginaAprobar(props, async ({ token }) => {
    const [datos, obra] = await Promise.all([archivosDePantalla(token), props.searchParams.then((p) => obraActual(p.obra))]);
    const deLaObra = datos.archivos.filter((a) => a.obra === null || a.obra.id === obra?.id);
    return <PantallaArchivosObra {...datos} archivos={deLaObra.map((a) => ({ ...a, puede_editar: false }))} />;
  });
}
