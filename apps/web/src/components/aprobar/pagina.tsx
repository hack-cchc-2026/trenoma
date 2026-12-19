import "server-only";
import type { Token } from "@trenoma/contracts";
import type { ReactNode } from "react";
import { SinObra } from "@/components/sin-obra";
import { pendientesDe } from "@/lib/agente/vista";
import { propuestasDe } from "@/lib/hallazgos/propuestas";
import { datosAprobar, type DatosAprobar } from "@/lib/hallazgos/servidor";
import { faltaObra } from "@/lib/obra";
import { exigirSeccion } from "@/lib/sesion";
import { MarcoAprobar } from "./marco";

export interface PropsPagina {
  searchParams: Promise<{ obra?: string | string[]; ver?: string | string[] }>;
}

type Contenido = DatosAprobar & ReturnType<typeof propuestasDe> & { token: Token; ver: string | null };

/** Lo común de las cuatro pestañas: permiso, construcción, datos y los números del submenú. */
export async function paginaAprobar({ searchParams }: PropsPagina, contenido: (datos: Contenido) => ReactNode | Promise<ReactNode>) {
  const token = await exigirSeccion("/aprobar");
  const falta = await faltaObra(token);
  if (falta) return <SinObra seccion="Aprobar" falta={falta} />;
  const { obra, ver } = await searchParams;
  const datos = await datosAprobar(token, obra);
  const { vista } = datos.vivo;
  const lista = propuestasDe(datos.hallazgos, vista?.encargos ?? [], datos.cuadrillas, vista?.personas ?? []);
  return (
    <MarcoAprobar
      // Solo si la construcción de la dirección es de la persona.
      obra={typeof obra === "string" && obra === datos.obraId ? obra : null}
      cuentas={{
        propuestas: datos.error ? null : lista.propuestas.length + lista.reemplazos.length,
        cerrar: vista && pendientesDe(vista).cerrar.length,
      }}
    >
      {await contenido({ ...datos, ...lista, token, ver: typeof ver === "string" ? ver : null })}
    </MarcoAprobar>
  );
}
