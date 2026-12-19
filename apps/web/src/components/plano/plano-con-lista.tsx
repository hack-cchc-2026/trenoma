"use client";

import type { Hallazgo } from "@trenoma/contracts";
import { Button, cn } from "@trenoma/ui";
import { useRef, useState } from "react";
import { AccionesJefa, SolucionHallazgo } from "./detalle-hallazgo.tsx";
import { ListaDia } from "./lista-dia.tsx";
import { VisorPlanoObra } from "./visor-plano-obra.tsx";
import type { VisorPlanoProps } from "./visor-plano.tsx";

/**
 * Pantalla /plano (tareas 1.2, 1.7 y 2.3): el visor 2D / 3D y, al lado, la lista priorizada del día.
 * Tocar un hallazgo de la lista lo ubica en el plano; tocarlo en el plano lo marca en la lista.
 * En el celular la lista va debajo y el plano sube a la vista al elegir uno.
 */
export function PlanoConLista({
  className,
  puedeDecidir = false,
  obraId = null,
  inicial = null,
  ...visor
}: Omit<VisorPlanoProps, "vista3d" | "seleccionado" | "onSeleccionarHallazgo" | "detalle"> & {
  /** La jefa de obra cierra trabajos terminados y va a aprobar propuestas desde el detalle. */
  puedeDecidir?: boolean;
  /** Obra que se está viendo, para abrirla en Aprobar. null en modo de ejemplo. */
  obraId?: string | null;
  /** Hallazgo elegido al entrar (`/plano?ver=`), por ejemplo desde «Ver en plano» de Aprobar. */
  inicial?: string | null;
}) {
  const [seleccionado, setSeleccionado] = useState<string | null>(() => (inicial && visor.hallazgos?.some((h) => h.id === inicial) ? inicial : null));
  const lienzo = useRef<HTMLDivElement>(null);
  const abajo = useRef<HTMLElement>(null);
  const elegido = visor.hallazgos?.find((h) => h.id === seleccionado);
  const detalle = (h: Hallazgo) => (
    <>
      <SolucionHallazgo hallazgo={h} />
      {puedeDecidir && <AccionesJefa key={h.id} hallazgo={h} obraId={obraId} />}
    </>
  );

  const verEnPlano = (h: Hallazgo) => {
    setSeleccionado(h.id);
    if (window.matchMedia("(max-width: 1023px)").matches) lienzo.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className={cn("grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1fr)_22rem]", className)}>
      <div ref={lienzo} className="flex min-h-0 scroll-mt-3 flex-col">
        <VisorPlanoObra
          {...visor}
          seleccionado={seleccionado}
          onSeleccionarHallazgo={(h) => setSeleccionado(h?.id ?? null)}
          detalle={(h) => (
            <>
              <div className="hidden sm:block">{detalle(h)}</div>
              {/* En el celular la solución va debajo: dentro de la ficha taparía el plano. */}
              <Button
                variant="secondary"
                className="mt-3 w-full sm:hidden"
                onClick={() => abajo.current?.scrollIntoView({ behavior: "smooth", block: "center" })}
              >
                Ver solución
              </Button>
            </>
          )}
          className="min-h-[560px] flex-1"
        />
        {elegido && (
          <section ref={abajo} aria-label={`Solución de ${elegido.codigo}`} className="mt-3 rounded-lg border border-border bg-card p-3 sm:hidden">
            <p className="dato text-xs text-muted-foreground">{elegido.codigo}</p>
            <h2 className="text-lg leading-tight">{elegido.tipo}</h2>
            {detalle(elegido)}
          </section>
        )}
      </div>
      <ListaDia
        hallazgos={visor.hallazgos ?? []}
        seleccionado={seleccionado}
        onVerEnPlano={verEnPlano}
        className="lg:max-h-[calc(100dvh-9rem)]"
      />
    </div>
  );
}
