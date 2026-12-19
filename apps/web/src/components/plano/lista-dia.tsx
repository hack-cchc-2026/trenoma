"use client";

import type { Hallazgo } from "@trenoma/contracts";
import { cn, ORDEN_PRIORIDAD, PRIORIDAD, SemaforoIcono } from "@trenoma/ui";
import { AlarmClock, MapPin, Sparkles } from "lucide-react";
import { useMemo } from "react";
import { etiquetaServicio, fechaDelDia, horaDelReporte, listaDelDia, resumenDelDia, type ItemDia } from "../../lib/plano/semaforo.ts";

export interface ListaDiaProps {
  hallazgos: Hallazgo[];
  /** Id del hallazgo que está abierto en el plano. */
  seleccionado?: string | null;
  /** Al tocar uno: el plano lo ubica. */
  onVerEnPlano?: (hallazgo: Hallazgo) => void;
  /** Para las pruebas y la demo; por defecto, ahora. */
  ahora?: Date;
  className?: string;
}

/**
 * Lista priorizada del día (tarea 2.3): hallazgos abiertos, primero los rojos y dentro de cada color
 * el más antiguo, con su nivel de servicio y lo vencido destacado. Al tocar uno, se ubica en el plano.
 */
export function ListaDia({ hallazgos, seleccionado, onVerEnPlano, ahora, className }: ListaDiaProps) {
  const items = useMemo(() => listaDelDia(hallazgos, ahora), [hallazgos, ahora]);
  const resumen = resumenDelDia(items);
  const fecha = fechaDelDia(ahora);

  return (
    <section aria-labelledby="titulo-lista-dia" className={cn("flex min-h-0 flex-col rounded-lg border border-border bg-card", className)}>
      <header className="border-b border-border p-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="titulo-lista-dia" className="text-xl">
            Lista del día
          </h2>
          <p className="text-sm text-muted-foreground first-letter:uppercase" suppressHydrationWarning>
            {fecha}
          </p>
        </div>
        <p className="mt-1 text-sm text-muted-foreground" suppressHydrationWarning>
          {resumen.abiertos === 0
            ? "Sin hallazgos abiertos."
            : `${resumen.abiertos} ${resumen.abiertos === 1 ? "abierto" : "abiertos"}, ordenados por prioridad y antigüedad.`}
          {resumen.vencidos > 0 && (
            <span className="font-semibold text-destructive">
              {" "}
              {resumen.vencidos === 1 ? "1 vencido." : `${resumen.vencidos} vencidos.`}
            </span>
          )}
        </p>
        <ul aria-label="Abiertos por prioridad" className="mt-2 grid grid-cols-3 gap-1.5">
          {ORDEN_PRIORIDAD.map((p) => (
            <li key={p} className="flex items-center gap-1.5 rounded-md border border-border px-2 py-1.5 text-xs font-medium">
              <SemaforoIcono prioridad={p} className="size-3.5" />
              <span className="min-w-0 truncate">{PRIORIDAD[p].plazo}</span>
              <span className="dato ml-auto text-sm">{resumen.porPrioridad[p]}</span>
            </li>
          ))}
        </ul>
      </header>

      {items.length === 0 ? (
        <p className="p-4 text-sm text-muted-foreground">Cuando el agente proponga hallazgos, aparecen aquí en orden de urgencia.</p>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
          {ORDEN_PRIORIDAD.map((p) => {
            const grupo = items.filter((i) => i.hallazgo.prioridad === p);
            if (grupo.length === 0) return null;
            return (
              <div key={p} className="pb-1">
                <h3 className="rotulo flex items-center gap-1.5 px-2 pt-2 pb-1 text-muted-foreground">
                  <SemaforoIcono prioridad={p} className="size-3" />
                  {PRIORIDAD[p].etiqueta} · {PRIORIDAD[p].plazo}
                </h3>
                <ol className="flex flex-col gap-0.5">
                  {grupo.map((item) => (
                    <li key={item.hallazgo.id}>
                      <FilaDia item={item} ahora={ahora} activo={item.hallazgo.id === seleccionado} onClick={() => onVerEnPlano?.(item.hallazgo)} />
                    </li>
                  ))}
                </ol>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

function FilaDia({ item, ahora, activo, onClick }: { item: ItemDia; ahora?: Date; activo: boolean; onClick: () => void }) {
  const { hallazgo: h, servicio } = item;
  const propuesto = h.estado === "propuesto";
  const quien = h.asignacion?.trabajador?.nombre ?? h.asignacion?.cuadrilla.nombre;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={activo || undefined}
      aria-label={`${h.codigo} ${h.tipo} en ${h.zona?.codigo ?? "zona sin ubicar"}, ${PRIORIDAD[h.prioridad].etiqueta}, ${etiquetaServicio(servicio).toLowerCase()}. Ver en plano`}
      className={cn(
        "flex min-h-14 w-full items-start gap-3 rounded-md border px-2.5 py-2 text-left transition-colors hover:bg-muted",
        activo ? "border-foreground bg-muted" : "border-transparent",
        servicio.vencido && !activo && "border-l-destructive border-l-4",
      )}
    >
      <SemaforoIcono prioridad={h.prioridad} className="mt-0.5 size-4" pulso={propuesto && h.prioridad === "rojo"} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className="truncate font-semibold leading-tight">{h.tipo}</span>
          <span className="dato ml-auto shrink-0 text-xs text-muted-foreground" suppressHydrationWarning>
            {horaDelReporte(h.creado_en, ahora)}
          </span>
        </span>
        <span className="dato mt-0.5 flex items-center gap-1 truncate text-xs text-muted-foreground">
          <MapPin className="size-3 shrink-0" aria-hidden />
          {h.codigo} · {h.zona ? `${h.zona.codigo} · ${h.zona.nombre}` : "sin ubicar en el plano"}
        </span>
        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
          <span
            className={cn("flex items-center gap-1", servicio.vencido ? "font-semibold text-destructive" : servicio.porVencer ? "font-semibold text-foreground" : "text-muted-foreground")}
            suppressHydrationWarning
          >
            <AlarmClock className="size-3.5" aria-hidden />
            {etiquetaServicio(servicio)}
          </span>
          {propuesto ? (
            <span className="flex items-center gap-1 text-primary-ink">
              <Sparkles className="size-3.5" aria-hidden /> Propuesta del agente
            </span>
          ) : (
            quien && <span className="truncate text-muted-foreground">{quien}</span>
          )}
        </span>
      </span>
    </button>
  );
}
