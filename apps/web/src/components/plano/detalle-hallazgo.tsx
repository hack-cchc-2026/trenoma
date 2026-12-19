"use client";

import type { Hallazgo } from "@trenoma/contracts";
import { Button, cn } from "@trenoma/ui";
import { CheckCheck, HardHat, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { decidir, type Resultado } from "@/app/(obra)/aprobar/acciones";
import { urlAprobar } from "@/lib/enlaces";

/** Qué hay que hacer y quién lo hace. Si falta que la jefa decida, se ve como propuesta del agente. */
export function SolucionHallazgo({ hallazgo: h }: { hallazgo: Hallazgo }) {
  const propuesto = h.estado === "propuesto";
  const asignacion = h.asignacion ?? h.asignacion_propuesta;
  return (
    <section className={cn("mt-3 rounded-md p-2.5", propuesto ? "borde-propuesta bg-primary-soft/40" : "border border-border bg-muted/50")}>
      <p className="rotulo flex items-center gap-1.5 text-primary-ink">
        {propuesto && <Sparkles className="size-3.5" aria-hidden />}
        {propuesto ? "Propuesta del agente" : "Solución"}
      </p>
      <p className="mt-1 text-sm leading-snug">{h.solucion_propuesta}</p>
      <p className="mt-2 flex items-start gap-1.5 text-sm font-medium">
        <HardHat className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
        {asignacion
          ? `${asignacion.trabajador?.nombre ?? "Sin trabajador"} · ${asignacion.cuadrilla.nombre}`
          : "Sin cuadrilla asignada"}
      </p>
    </section>
  );
}

/**
 * Lo que puede hacer la jefa de obra desde el plano: ir a aprobar una propuesta o cerrar un trabajo terminado.
 * Cerrar no se deshace, así que se confirma. Los permisos los revisa de nuevo el servidor.
 */
export function AccionesJefa({ hallazgo: h, obraId }: { hallazgo: Hallazgo; obraId: string | null }) {
  const [confirmando, setConfirmando] = useState(false);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [guardando, empezar] = useTransition();
  const router = useRouter();

  const cerrar = () =>
    empezar(async () => {
      try {
        setResultado(await decidir(h.id, { accion: "cerrar" }));
      } catch {
        setResultado({ ok: false, mensaje: "No se sabe si quedó cerrado. Revisa la señal y mira si sigue en la lista." });
      }
      setConfirmando(false);
    });

  if (h.estado === "propuesto") {
    return (
      <Button
        variant="secondary"
        className="mt-3 w-full"
        onClick={() => router.push(urlAprobar(obraId, h.id))}
      >
        Revisar en Aprobar
      </Button>
    );
  }
  return (
    <div className="mt-3">
      <div role="status" className="empty:hidden">
        {resultado?.ok && <p className="text-sm font-medium text-primary-ink">{resultado.mensaje}</p>}
      </div>
      <div role="alert" className="empty:hidden">
        {resultado && !resultado.ok && <p className="mb-2 text-sm text-destructive">{resultado.mensaje}</p>}
      </div>
      {(h.estado === "aprobado" || h.estado === "modificado") &&
        (confirmando ? (
          <div className="flex flex-col gap-2">
            <p className="text-sm">¿El trabajo está terminado en terreno? Sale de la lista del día y queda en el registro.</p>
            <div className="flex gap-2">
              <Button className="flex-1" onClick={cerrar} disabled={guardando}>
                {guardando ? "Cerrando…" : `Cerrar ${h.codigo}`}
              </Button>
              <Button variant="secondary" onClick={() => setConfirmando(false)} disabled={guardando}>
                Volver
              </Button>
            </div>
          </div>
        ) : (
          <Button variant="secondary" className="w-full" onClick={() => setConfirmando(true)}>
            <CheckCheck aria-hidden /> Cerrar trabajo terminado
          </Button>
        ))}
    </div>
  );
}
