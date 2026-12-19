"use client";

import { Check, FileUp } from "lucide-react";
import { useId, type ReactNode } from "react";
import { campo } from "../lib/campo";
import { cn } from "../lib/cn";

interface CasillaProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
  /** Explicación bajo el texto. */
  ayuda?: ReactNode;
  name?: string;
  disabled?: boolean;
  className?: string;
}

/** Sí o no, con su texto. Reemplaza a `<input type="checkbox">`: se toca toda la línea. */
export function Casilla({ checked, onChange, children, ayuda, name, disabled, className }: CasillaProps) {
  return (
    <label className={cn("flex min-h-11 cursor-pointer gap-3 has-disabled:cursor-default has-disabled:opacity-50", ayuda ? "items-start" : "items-center", className)}>
      <span className={cn("relative size-5 shrink-0", ayuda && "mt-0.5")}>
        <input
          type="checkbox"
          name={name}
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          disabled={disabled}
          className="peer block size-5 cursor-pointer appearance-none rounded-sm border-[1.5px] border-muted-foreground bg-card transition-colors checked:border-primary checked:bg-primary disabled:cursor-default"
        />
        <Check className="pointer-events-none absolute inset-0 m-auto hidden size-4 text-primary-foreground peer-checked:block" strokeWidth={3} aria-hidden />
      </span>
      <span className="min-w-0">
        {children}
        {ayuda && <span className="block text-sm text-muted-foreground">{ayuda}</span>}
      </span>
    </label>
  );
}

interface OpcionesProps<V extends string> {
  value: V;
  onChange: (value: V) => void;
  opciones: readonly { value: V; label: string; detalle?: string }[];
  "aria-label": string;
  disabled?: boolean;
  /** Las columnas, por ejemplo `grid-cols-3`. */
  className?: string;
}

/** Pocas opciones, todas a la vista. Con más de cuatro usa `Selector`. */
export function Opciones<V extends string>({ value, onChange, opciones, disabled, className, "aria-label": etiqueta }: OpcionesProps<V>) {
  const grupo = useId();
  return (
    <div role="radiogroup" aria-label={etiqueta} className={cn("grid gap-2", className)}>
      {opciones.map((o) => (
        <label
          key={o.value}
          className={cn(
            // `relative`: sin esto, el input escondido estira la página y aparece otra barra de scroll.
            "relative flex min-h-14 cursor-pointer flex-col justify-center gap-1 rounded-md border px-3 py-2 leading-tight transition-colors has-disabled:cursor-default has-disabled:opacity-50 has-focus-visible:ring-3 has-focus-visible:ring-ring/20",
            !o.detalle && "items-center text-center",
            o.value === value ? "border-primary bg-primary-soft text-primary-ink shadow-[inset_0_-2px_0_var(--color-primary)]" : "border-border-strong bg-card hover:bg-muted",
          )}
        >
          <input type="radio" name={grupo} value={o.value} checked={o.value === value} onChange={() => onChange(o.value)} disabled={disabled} className="sr-only" />
          <span className="font-semibold">{o.label}</span>
          {o.detalle && <span className="text-sm">{o.detalle}</span>}
        </label>
      ))}
    </div>
  );
}

interface InputArchivoProps {
  archivo: File | null;
  onChange: (archivo: File | null) => void;
  /** Qué se lee antes de elegir. */
  children?: ReactNode;
  accept?: string;
  id?: string;
  disabled?: boolean;
  className?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
}

/** Elegir un archivo del equipo. Reemplaza al botón de `<input type="file">`, que cada navegador escribe distinto. */
export function InputArchivo({ archivo, onChange, children = "Elegir archivo", accept, id, disabled, className, ...aria }: InputArchivoProps) {
  return (
    <label
      className={cn(
        campo,
        "relative flex min-h-11 cursor-pointer items-center gap-2 py-2 hover:bg-muted has-disabled:cursor-default has-disabled:opacity-50 has-focus-visible:border-ring has-focus-visible:ring-3 has-focus-visible:ring-ring/20",
        className,
      )}
    >
      <FileUp className="size-5 shrink-0 text-muted-foreground" aria-hidden />
      <span className="min-w-0 flex-1 truncate">{archivo?.name ?? children}</span>
      {archivo && <span className="shrink-0 text-sm font-semibold">Cambiar</span>}
      <input
        {...aria}
        id={id}
        type="file"
        accept={accept}
        disabled={disabled}
        // Vacío al abrir: así se puede volver a elegir el mismo archivo.
        onClick={(e) => {
          e.currentTarget.value = "";
        }}
        // Si se cierra la ventana sin elegir, se queda el que estaba.
        onChange={(e) => e.target.files?.[0] && onChange(e.target.files[0])}
        className="sr-only"
      />
    </label>
  );
}
