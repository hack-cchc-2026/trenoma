import { Pause, Play } from "lucide-react";
import { cn } from "../lib/cn";
import { Button } from "./button";

interface AgenteEstadoProps {
  activo: boolean;
  /** Solo la jefa de obra puede pausar. Sin handler, se muestra solo el estado. */
  onToggle?: () => void;
  className?: string;
}

/** Estado del agente y botón de pausa (estándar agéntico: la jefa de obra puede detenerlo). */
export function AgenteEstado({ activo, onToggle, className }: AgenteEstadoProps) {
  return (
    <div className={cn("inline-flex items-center gap-2", className)}>
      <span
        className={cn(
          "inline-flex h-8 items-center gap-2 rounded-sm px-2.5 text-xs font-semibold",
          activo ? "bg-primary-soft text-primary-ink" : "bg-muted text-muted-foreground",
        )}
        role="status"
      >
        <span className={cn("size-2 rounded-full", activo ? "bg-primary" : "bg-border-strong")} aria-hidden />
        {activo ? "Agente activo" : "Agente en pausa"}
      </span>
      {onToggle && (
        <Button variant="secondary" size="sm" onClick={onToggle}>
          {activo ? <Pause aria-hidden /> : <Play aria-hidden />}
          {activo ? "Pausar" : "Reanudar"}
        </Button>
      )}
    </div>
  );
}
