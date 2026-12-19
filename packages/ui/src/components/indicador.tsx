import type { ReactNode } from "react";
import { cn } from "../lib/cn";
import type { Prioridad } from "../lib/dominio";
import { SemaforoIcono } from "./semaforo";

interface IndicadorProps {
  etiqueta: string;
  valor: ReactNode;
  /** Unidad pequeña junto al valor: "h", "m²", "%". */
  unidad?: string;
  detalle?: ReactNode;
  prioridad?: Prioridad;
  className?: string;
}

/** Cifra destacada para tableros e indicadores. */
export function Indicador({ etiqueta, valor, unidad, detalle, prioridad, className }: IndicadorProps) {
  return (
    <div className={cn("rounded-lg border border-border bg-card p-4", className)}>
      <p className="rotulo flex items-center gap-1.5 text-muted-foreground">
        {prioridad && <SemaforoIcono prioridad={prioridad} className="size-3" />}
        {etiqueta}
      </p>
      <p className="mt-2 flex items-baseline gap-1">
        <span className="font-display text-4xl leading-none tabular-nums">{valor}</span>
        {unidad && <span className="dato text-sm text-muted-foreground">{unidad}</span>}
      </p>
      {detalle && <p className="mt-1.5 text-sm text-muted-foreground">{detalle}</p>}
    </div>
  );
}
