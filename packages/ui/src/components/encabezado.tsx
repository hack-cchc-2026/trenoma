import type { ReactNode } from "react";
import { cn } from "../lib/cn";
import { ROL, type Rol } from "../lib/dominio";

/** Marca: rótulo de plano con el nombre del producto. */
export function Marca({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <svg viewBox="0 0 24 24" className="size-6 text-primary" aria-hidden>
        <rect x="2" y="2" width="20" height="20" rx="2" fill="currentColor" />
        <path d="M6 17V8l6 5 6-5v9" fill="none" stroke="#fff" strokeWidth="2" strokeLinejoin="round" />
      </svg>
      <span className="font-display text-lg tracking-wide">MODUAR</span>
    </span>
  );
}

interface EncabezadoProps {
  obra: string;
  empresa: string;
  rol: Rol;
  /** Contenido a la derecha: AgenteEstado, menú de usuario, etc. */
  acciones?: ReactNode;
  className?: string;
}

/** Barra superior común a todas las pantallas. Siempre muestra empresa y obra (aislamiento visible). */
export function Encabezado({ obra, empresa, rol, acciones, className }: EncabezadoProps) {
  return (
    <header
      className={cn(
        "sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-card/95 px-4 backdrop-blur-sm",
        className,
      )}
    >
      <Marca />
      <span className="h-6 w-px bg-border" aria-hidden />
      <div className="min-w-0 flex-1 leading-tight">
        <p className="truncate text-sm font-semibold">{obra}</p>
        <p className="dato truncate text-[0.6875rem] text-muted-foreground">
          {empresa} · {ROL[rol]}
        </p>
      </div>
      {acciones}
    </header>
  );
}
