"use client";

import type { Hallazgo } from "@trenoma/contracts";
import { cn } from "@trenoma/ui";
import { useRef, useState } from "react";
import { ListaDia } from "./lista-dia.tsx";
import { VisorPlanoObra } from "./visor-plano-obra.tsx";
import type { VisorPlanoProps } from "./visor-plano.tsx";

/**
 * Pantalla /plano (tareas 1.2, 1.7 y 2.3): el visor 2D / 3D y, al lado, la lista priorizada del día.
 * Tocar un hallazgo de la lista lo ubica en el plano; tocarlo en el plano lo marca en la lista.
 * En el celular la lista va debajo y el plano sube a la vista al elegir uno.
 */
export function PlanoConLista({ className, ...visor }: Omit<VisorPlanoProps, "vista3d" | "seleccionado" | "onSeleccionarHallazgo">) {
  const [seleccionado, setSeleccionado] = useState<string | null>(null);
  const lienzo = useRef<HTMLDivElement>(null);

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
          className="min-h-[560px] flex-1"
        />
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
