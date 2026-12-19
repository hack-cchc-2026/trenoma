import { Eye, EyeOff } from "lucide-react";
import { cn } from "../lib/cn";
import { CAPA } from "../lib/dominio";

export type CapaVisible = keyof typeof CAPA | "hallazgos";

const muestra: Record<CapaVisible, string> = {
  arquitectura: "bg-capa-arquitectura",
  estructura: "bg-capa-estructura",
  electrica: "bg-capa-electrica",
  sanitaria: "bg-capa-sanitaria",
  clima: "bg-capa-clima",
  gas: "bg-capa-gas",
  hallazgos: "bg-[conic-gradient(var(--rojo)_0_33%,var(--amarillo)_0_66%,var(--verde)_0)]",
};

const etiqueta: Record<CapaVisible, string> = { ...CAPA, hallazgos: "Hallazgos" };

interface CapaToggleProps {
  capa: CapaVisible;
  activa: boolean;
  onChange: (activa: boolean) => void;
  /** Cantidad de elementos en la capa (ej. hallazgos abiertos). */
  cantidad?: number;
  className?: string;
}

/** Interruptor de una capa del plano. Se apilan en un <PanelFlotante> sobre el lienzo. */
export function CapaToggle({ capa, activa, onChange, cantidad, className }: CapaToggleProps) {
  const Icono = activa ? Eye : EyeOff;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={activa}
      onClick={() => onChange(!activa)}
      className={cn(
        "flex min-h-11 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-sm transition-colors hover:bg-muted",
        !activa && "text-muted-foreground",
        className,
      )}
    >
      <span className={cn("size-3.5 shrink-0 rounded-[3px]", muestra[capa], !activa && "opacity-30")} aria-hidden />
      <span className={cn("flex-1 font-medium", !activa && "line-through decoration-1")}>{etiqueta[capa]}</span>
      {cantidad !== undefined && <span className="dato text-xs text-muted-foreground">{cantidad}</span>}
      <Icono className="size-4 shrink-0 opacity-70" aria-hidden />
    </button>
  );
}

interface VistaSelectorProps {
  value: "2d" | "3d";
  onChange: (v: "2d" | "3d") => void;
  className?: string;
}

/** Cambio de vista del plano 2D / 3D. */
export function VistaSelector({ value, onChange, className }: VistaSelectorProps) {
  return (
    <div role="radiogroup" aria-label="Vista del plano" className={cn("inline-flex rounded-md border border-border bg-card p-0.5", className)}>
      {(["2d", "3d"] as const).map((v) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={cn(
            "dato h-9 min-w-12 rounded-[4px] px-3 text-sm font-medium uppercase transition-colors",
            value === v ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {v}
        </button>
      ))}
    </div>
  );
}
