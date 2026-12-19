"use client";

import type { InputHTMLAttributes, LabelHTMLAttributes, ReactNode, TextareaHTMLAttributes } from "react";
import { useId } from "react";
import { cn } from "../lib/cn";

const campo =
  "w-full rounded-md border border-input bg-card px-3 text-base text-foreground placeholder:text-muted-foreground/80 transition-colors focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/20 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20";

/** Texto de 16 px mínimo: evita el zoom automático de iOS al enfocar. */
export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(campo, "h-11", className)} {...props} />;
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(campo, "min-h-24 py-2.5 leading-normal", className)} {...props} />;
}

export function Label({ className, ...props }: LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn("text-sm font-semibold text-foreground", className)} {...props} />;
}

interface FieldProps {
  label: string;
  ayuda?: string;
  error?: string;
  children: (props: { id: string; "aria-describedby"?: string; "aria-invalid"?: boolean }) => ReactNode;
  className?: string;
}

/** Etiqueta + control + ayuda/error, con los ids de accesibilidad conectados. */
export function Field({ label, ayuda, error, children, className }: FieldProps) {
  const id = useId();
  const descId = error || ayuda ? `${id}-desc` : undefined;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      {children({ id, "aria-describedby": descId, "aria-invalid": error ? true : undefined })}
      {(error || ayuda) && (
        <p id={descId} className={cn("text-sm", error ? "text-destructive" : "text-muted-foreground")}>
          {error ?? ayuda}
        </p>
      )}
    </div>
  );
}
