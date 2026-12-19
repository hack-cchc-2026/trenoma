import { Bot, Camera, SendHorizontal } from "lucide-react";
import type { FormEvent, ReactNode } from "react";
import { cn } from "../lib/cn";
import { Button } from "./button";

interface MensajeChatProps {
  autor: "persona" | "agente";
  nombre?: string;
  hora?: string;
  fotoUrl?: string;
  children?: ReactNode;
  className?: string;
}

/**
 * Burbuja de chat. Presentacional: el bloque WEB la alimenta con useChat del AI SDK.
 * La persona va a la derecha en tinta; el agente a la izquierda con borde punteado
 * (lo que dice el agente es propuesta hasta que alguien lo aprueba).
 */
export function MensajeChat({ autor, nombre, hora, fotoUrl, children, className }: MensajeChatProps) {
  const esAgente = autor === "agente";
  return (
    <div className={cn("flex gap-2", esAgente ? "justify-start" : "justify-end", className)}>
      {esAgente && (
        <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
          <Bot className="size-4.5" aria-hidden />
        </span>
      )}
      <div className={cn("flex max-w-[85%] flex-col gap-1", esAgente ? "items-start" : "items-end")}>
        {(nombre || hora) && (
          <span className="dato text-[0.6875rem] text-muted-foreground">
            {nombre ?? (esAgente ? "Agente MODUAR" : "")} {hora && `· ${hora}`}
          </span>
        )}
        <div
          className={cn(
            "overflow-hidden rounded-lg text-[0.9375rem] leading-snug",
            esAgente ? "borde-propuesta bg-card text-foreground" : "bg-foreground text-background",
          )}
        >
          {fotoUrl && <img src={fotoUrl} alt="Foto adjunta" className="max-h-64 w-full object-cover" />}
          {children && <div className="px-3 py-2">{children}</div>}
        </div>
      </div>
    </div>
  );
}

/** Indicador de que el agente está pensando o usando herramientas. */
export function AgentePensando({ texto = "Revisando plano y partidas…" }: { texto?: string }) {
  return (
    <div className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
      <span className="flex gap-1" aria-hidden>
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="size-1.5 animate-bounce rounded-full bg-primary"
            style={{ animationDelay: `${i * 120}ms` }}
          />
        ))}
      </span>
      {texto}
    </div>
  );
}

interface ComposerTerrenoProps {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  onFoto?: () => void;
  deshabilitado?: boolean;
  placeholder?: string;
  className?: string;
}

/**
 * Barra de reporte del capataz: botón grande de cámara + frase + enviar.
 * La cámara es la acción principal en terreno: va primero y es la más grande.
 */
export function ComposerTerreno({
  value,
  onChange,
  onSubmit,
  onFoto,
  deshabilitado,
  placeholder = "¿Qué viste en terreno?",
  className,
}: ComposerTerrenoProps) {
  function enviar(e: FormEvent) {
    e.preventDefault();
    if (!deshabilitado) onSubmit();
  }
  return (
    <form
      onSubmit={enviar}
      className={cn("flex items-end gap-2 border-t border-border bg-card p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]", className)}
    >
      <Button type="button" size="icon" className="size-12" onClick={onFoto} aria-label="Sacar foto">
        <Camera className="size-6!" aria-hidden />
      </Button>
      <label className="sr-only" htmlFor="composer-terreno">
        Mensaje
      </label>
      <textarea
        id="composer-terreno"
        rows={1}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="max-h-32 min-h-12 flex-1 resize-none rounded-md border border-input bg-background px-3 py-3 text-base leading-tight placeholder:text-muted-foreground/80 focus-visible:border-ring focus-visible:outline-none"
      />
      <Button type="submit" variant="secondary" size="icon" className="size-12" disabled={deshabilitado || !value.trim()} aria-label="Enviar">
        <SendHorizontal className="size-5!" aria-hidden />
      </Button>
    </form>
  );
}
