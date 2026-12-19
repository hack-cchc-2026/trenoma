import { Camera, Check, ChevronRight, HardHat, MapPin, PencilLine, Sparkles, X } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../lib/cn";
import type { EstadoHallazgo, Prioridad } from "../lib/dominio";
import { Button } from "./button";
import { EstadoBadge } from "./estado-hallazgo";
import { SemaforoBadge, SemaforoIcono } from "./semaforo";

/**
 * Datos que muestra la UI. El bloque WEB mapea desde el tipo Hallazgo de
 * packages/contracts a esta forma (así el diseño no depende del contrato).
 */
export interface HallazgoVista {
  id: string;
  prioridad: Prioridad;
  estado: EstadoHallazgo;
  /** Tipo de problema: "Filtración", "Falta baranda", "Fisura en muro"... */
  tipo: string;
  /** Código o nombre del recinto: "D-304 · Baño". */
  zona: string;
  /** Frase del capataz tal como la escribió. */
  texto: string;
  fotoUrl?: string;
  reportadoPor?: string;
  /** Hora legible, ya formateada: "09:42" o "ayer 17:10". */
  hora?: string;
  solucion?: string;
  trabajador?: string;
  /** Partida asociada: "3.2.1 Impermeabilización". */
  partida?: string;
  aprobadoPor?: string;
}

interface HallazgoCardProps {
  hallazgo: HallazgoVista;
  /** Muestra Aprobar / Cambiar / Rechazar si el estado es "propuesto". Solo jefa de obra. */
  puedeAprobar?: boolean;
  onAprobar?: () => void;
  onCambiar?: () => void;
  onRechazar?: () => void;
  onVerEnPlano?: () => void;
  className?: string;
}

export function HallazgoCard({
  hallazgo: h,
  puedeAprobar,
  onAprobar,
  onCambiar,
  onRechazar,
  onVerEnPlano,
  className,
}: HallazgoCardProps) {
  const pendiente = h.estado === "propuesto";
  return (
    <article
      className={cn(
        "relative overflow-hidden rounded-lg border border-border bg-card",
        "before:absolute before:inset-y-0 before:left-0 before:w-1",
        h.prioridad === "rojo" && "before:bg-rojo",
        h.prioridad === "amarillo" && "before:bg-amarillo",
        h.prioridad === "verde" && "before:bg-verde",
        className,
      )}
      aria-label={`Hallazgo ${h.tipo} en ${h.zona}, prioridad ${h.prioridad}`}
    >
      <header className="flex flex-wrap items-center gap-2 px-4 pt-3 pl-5">
        <SemaforoBadge prioridad={h.prioridad} pulso={pendiente && h.prioridad === "rojo"} />
        <EstadoBadge estado={h.estado} />
        {h.hora && <span className="dato ml-auto text-xs text-muted-foreground">{h.hora}</span>}
      </header>

      <div className="flex gap-3 px-4 pt-3 pl-5">
        <div className="min-w-0 flex-1">
          <h3 className="text-lg leading-tight">{h.tipo}</h3>
          <p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground">
            <MapPin className="size-3.5 shrink-0" aria-hidden />
            <span className="dato truncate">{h.zona}</span>
          </p>
          <blockquote className="mt-2 text-[0.9375rem] leading-snug text-foreground">
            “{h.texto}”
            {h.reportadoPor && (
              <footer className="mt-1 text-xs text-muted-foreground">— {h.reportadoPor}</footer>
            )}
          </blockquote>
        </div>
        <Foto url={h.fotoUrl} alt={`Foto: ${h.tipo} en ${h.zona}`} />
      </div>

      {(h.solucion || h.trabajador) && (
        <section
          className={cn(
            "mx-4 mt-3 ml-5 rounded-md p-3",
            pendiente ? "borde-propuesta bg-primary-soft/40" : "border border-border bg-muted/50",
          )}
        >
          <p className="rotulo flex items-center gap-1.5 text-primary-ink">
            {pendiente && <Sparkles className="size-3.5" aria-hidden />}
            {pendiente ? "Propuesta del agente" : "Solución"}
          </p>
          {h.solucion && <p className="mt-1 text-[0.9375rem] leading-snug">{h.solucion}</p>}
          <dl className="mt-2 grid gap-1 text-sm">
            {h.trabajador && (
              <Dato icono={<HardHat aria-hidden />} etiqueta="Asignar a">
                {h.trabajador}
              </Dato>
            )}
            {h.partida && (
              <Dato etiqueta="Partida">
                <span className="dato">{h.partida}</span>
              </Dato>
            )}
            {h.aprobadoPor && <Dato etiqueta="Aprobó">{h.aprobadoPor}</Dato>}
          </dl>
        </section>
      )}

      <footer className="flex flex-wrap items-center gap-2 p-3 pl-5">
        {puedeAprobar && pendiente ? (
          <>
            <Button onClick={onAprobar} className="flex-1 sm:flex-none">
              <Check aria-hidden /> Aprobar
            </Button>
            <Button variant="secondary" onClick={onCambiar}>
              <PencilLine aria-hidden /> Cambiar
            </Button>
            <Button variant="secondary" onClick={onRechazar}>
              <X aria-hidden /> Rechazar
            </Button>
          </>
        ) : null}
        {onVerEnPlano && (
          <Button variant="ghost" size="sm" onClick={onVerEnPlano} className="ml-auto">
            Ver en plano <ChevronRight aria-hidden />
          </Button>
        )}
      </footer>
    </article>
  );
}

function Foto({ url, alt }: { url?: string; alt: string }) {
  return (
    <div className="size-20 shrink-0 overflow-hidden rounded-md border border-border bg-muted sm:size-24">
      {url ? (
        <img src={url} alt={alt} className="size-full object-cover" loading="lazy" />
      ) : (
        <div className="flex size-full items-center justify-center text-muted-foreground">
          <Camera className="size-6" aria-label="Sin foto" />
        </div>
      )}
    </div>
  );
}

function Dato({ etiqueta, icono, children }: { etiqueta: string; icono?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-baseline gap-2">
      <dt className="flex w-20 shrink-0 items-center gap-1 text-muted-foreground [&_svg]:size-3.5">
        {icono}
        {etiqueta}
      </dt>
      <dd className="min-w-0 font-medium">{children}</dd>
    </div>
  );
}

interface HallazgoFilaProps {
  hallazgo: HallazgoVista;
  seleccionado?: boolean;
  onClick?: () => void;
  className?: string;
}

/** Fila compacta para la lista priorizada del día y paneles laterales del plano. */
export function HallazgoFila({ hallazgo: h, seleccionado, onClick, className }: HallazgoFilaProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={seleccionado || undefined}
      className={cn(
        "flex min-h-14 w-full items-center gap-3 rounded-md px-3 py-2 text-left transition-colors hover:bg-muted",
        seleccionado && "bg-primary-soft shadow-[inset_3px_0_0_var(--color-foreground)] hover:bg-primary-soft",
        className,
      )}
    >
      <SemaforoIcono prioridad={h.prioridad} className="size-4" pulso={h.estado === "propuesto" && h.prioridad === "rojo"} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold leading-tight">{h.tipo}</span>
        <span className="dato block truncate text-xs text-muted-foreground">{h.zona}</span>
      </span>
      {h.estado === "propuesto" ? (
        <Sparkles className="size-4 shrink-0 text-primary" aria-label="Propuesta pendiente" />
      ) : (
        <span className="sr-only">{h.estado}</span>
      )}
      {h.hora && <span className="dato shrink-0 text-xs text-muted-foreground">{h.hora}</span>}
    </button>
  );
}
