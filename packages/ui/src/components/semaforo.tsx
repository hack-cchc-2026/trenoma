import { cn } from "../lib/cn";
import { ORDEN_PRIORIDAD, PRIORIDAD, type Prioridad } from "../lib/dominio";

const fill: Record<Prioridad, string> = {
  rojo: "fill-rojo",
  amarillo: "fill-amarillo",
  verde: "fill-verde",
};

interface SemaforoIconoProps {
  prioridad: Prioridad;
  className?: string;
  /** Anillo pulsante para hallazgos rojos nuevos sin revisar. */
  pulso?: boolean;
}

/**
 * Forma + color: octágono rojo, triángulo amarillo, círculo verde.
 * La forma permite distinguir la prioridad sin depender del color.
 */
export function SemaforoIcono({ prioridad, className, pulso }: SemaforoIconoProps) {
  const { forma } = PRIORIDAD[prioridad];
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex size-4 shrink-0 items-center justify-center",
        pulso && prioridad === "rojo" && "rounded-full animate-pulso-rojo",
        className,
      )}
    >
      <svg viewBox="0 0 16 16" className={cn("size-full", fill[prioridad])}>
        {forma === "octagono" && <polygon points="5,1 11,1 15,5 15,11 11,15 5,15 1,11 1,5" />}
        {forma === "triangulo" && <polygon points="8,1.5 15,14.5 1,14.5" strokeLinejoin="round" />}
        {forma === "circulo" && <circle cx="8" cy="8" r="6.5" />}
      </svg>
    </span>
  );
}

const badge: Record<Prioridad, string> = {
  rojo: "bg-rojo-suave text-rojo-tinta",
  amarillo: "bg-amarillo-suave text-amarillo-tinta",
  verde: "bg-verde-suave text-verde-tinta",
};

interface SemaforoBadgeProps {
  prioridad: Prioridad;
  /** Muestra el plazo ("Hoy", "Esta semana", "Leve") junto a la etiqueta. */
  conPlazo?: boolean;
  size?: "sm" | "md";
  pulso?: boolean;
  className?: string;
}

export function SemaforoBadge({ prioridad, conPlazo = true, size = "sm", pulso, className }: SemaforoBadgeProps) {
  const meta = PRIORIDAD[prioridad];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-sm font-semibold",
        size === "sm" ? "px-2 py-0.5 text-xs" : "px-2.5 py-1 text-sm",
        badge[prioridad],
        className,
      )}
      title={meta.descripcion}
    >
      <SemaforoIcono prioridad={prioridad} pulso={pulso} className={size === "sm" ? "size-3" : "size-3.5"} />
      {meta.etiqueta}
      {conPlazo && <span className="font-normal opacity-85">· {meta.plazo}</span>}
    </span>
  );
}

interface SemaforoSelectorProps {
  value: Prioridad;
  onChange: (p: Prioridad) => void;
  name?: string;
  className?: string;
}

/** Selector de prioridad para que la jefa de obra la cambie al revisar. */
export function SemaforoSelector({ value, onChange, name = "prioridad", className }: SemaforoSelectorProps) {
  return (
    <div role="radiogroup" aria-label="Prioridad" className={cn("grid grid-cols-3 gap-1.5", className)}>
      {ORDEN_PRIORIDAD.map((p) => {
        const meta = PRIORIDAD[p];
        const activo = p === value;
        return (
          <label
            key={p}
            className={cn(
              "relative flex min-h-11 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-md border px-2 py-1.5 text-center transition-colors",
              activo ? cn(badge[p], "border-current") : "border-border bg-card hover:bg-muted",
            )}
          >
            <input
              type="radio"
              name={name}
              value={p}
              checked={activo}
              onChange={() => onChange(p)}
              className="sr-only"
            />
            <span className="flex items-center gap-1.5 text-sm font-semibold">
              <SemaforoIcono prioridad={p} className="size-3.5" />
              {meta.etiqueta}
            </span>
            <span className="text-xs opacity-80">{meta.plazo}</span>
          </label>
        );
      })}
    </div>
  );
}
