import type { Hallazgo } from "@trenoma/contracts";
import type { HallazgoVista } from "@trenoma/ui";

/** Hora "09:42" tal como la escribió el servidor (la hora local de la obra, que viene en la fecha ISO). */
export function horaDe(fecha: string): string {
  return fecha.slice(11, 16);
}

/** Pasa el Hallazgo del contrato a la forma que dibuja `HallazgoCard`. */
export function vistaDeHallazgo(h: Hallazgo): HallazgoVista {
  const asignacion = h.asignacion ?? h.asignacion_propuesta;
  return {
    id: h.id,
    prioridad: h.prioridad,
    estado: h.estado,
    tipo: h.tipo,
    zona: h.zona ? `${h.zona.codigo} · ${h.zona.nombre.split(" · ").at(-1)}` : "Sin ubicar en el plano",
    texto: h.texto,
    fotoUrl: h.foto_url ?? undefined,
    reportadoPor: h.reportado_por.nombre,
    hora: horaDe(h.creado_en),
    solucion: h.solucion_propuesta,
    trabajador: asignacion
      ? asignacion.trabajador
        ? `${asignacion.trabajador.nombre} · ${asignacion.cuadrilla.nombre}`
        : `${asignacion.cuadrilla.nombre} (sin nadie disponible)`
      : undefined,
    partida: h.partida ? `${h.partida.codigo} ${h.partida.nombre}` : undefined,
    aprobadoPor: h.aprobado_por?.nombre,
  };
}
