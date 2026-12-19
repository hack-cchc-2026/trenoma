import { Check, CheckCheck, PencilLine, Sparkles, X } from "lucide-react";
import { cn } from "../lib/cn";
import { ESTADO, type EstadoHallazgo } from "../lib/dominio";

const estilo: Record<EstadoHallazgo, string> = {
  propuesto: "borde-propuesta bg-primary-soft/60 text-primary-ink",
  aprobado: "bg-primary text-primary-foreground",
  modificado: "bg-primary-soft text-primary-ink",
  rechazado: "bg-muted text-muted-foreground line-through decoration-1",
  cerrado: "bg-foreground text-background",
};

const icono = {
  propuesto: Sparkles,
  aprobado: Check,
  modificado: PencilLine,
  rechazado: X,
  cerrado: CheckCheck,
} as const;

/**
 * Estado del hallazgo. Nunca usa rojo/amarillo/verde (reservados para prioridad).
 * "Propuesto" lleva borde punteado: es lo que sugiere el agente y aún no aprueba nadie.
 */
export function EstadoBadge({ estado, className }: { estado: EstadoHallazgo; className?: string }) {
  const Icono = icono[estado];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-sm px-2 py-0.5 text-xs font-semibold [&_svg]:size-3.5",
        estilo[estado],
        className,
      )}
      title={ESTADO[estado].descripcion}
    >
      <Icono aria-hidden />
      {ESTADO[estado].etiqueta}
    </span>
  );
}
