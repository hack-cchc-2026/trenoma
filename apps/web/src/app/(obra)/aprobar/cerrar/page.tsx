import { paginaAprobar, type PropsPagina } from "@/components/aprobar/pagina";
import { pendientesDe } from "@/lib/agente/vista";
import { PantallaCerrar } from "./pantalla";

/** Trabajos que la persona dice que terminó: la jefa los cierra o los devuelve. */
export default function PorCerrarPagina(props: PropsPagina) {
  return paginaAprobar(props, ({ vivo }) => (
    <PantallaCerrar encargos={vivo.vista ? pendientesDe(vivo.vista).cerrar : []} obraId={vivo.obraId} aviso={vivo.aviso} error={vivo.error} />
  ));
}
