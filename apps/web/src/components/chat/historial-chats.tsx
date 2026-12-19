"use client";

import { Badge, Button, cn } from "@trenoma/ui";
import { History, MessageCircle, Plus, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { almacenHistorial, EVENTO_HISTORIAL, type ChatGuardado } from "@/lib/chat/historial";

/** Lista de chats guardados de la persona en esta obra, al día con lo que haga la burbuja u otra pestaña. */
export function useHistorial(persona: string, obraId: string | null) {
  const [lista, setLista] = useState<ChatGuardado[]>([]);
  const refrescar = useCallback(() => setLista(almacenHistorial(persona, obraId).leer()), [persona, obraId]);
  useEffect(() => {
    refrescar();
    window.addEventListener(EVENTO_HISTORIAL, refrescar);
    window.addEventListener("storage", refrescar);
    return () => {
      window.removeEventListener(EVENTO_HISTORIAL, refrescar);
      window.removeEventListener("storage", refrescar);
    };
  }, [refrescar]);
  return { lista, borrar: (id: string) => almacenHistorial(persona, obraId).borrar(id) };
}

const fecha = new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

interface Props {
  lista: ChatGuardado[];
  actual: string | null;
  onAbrir: (chat: ChatGuardado) => void;
  onNuevo: () => void;
  onBorrar: (id: string) => void;
  onCerrar?: () => void;
  className?: string;
}

/** 3.24: ventana con el historial de chats de reporte. */
export function HistorialChats({ lista, actual, onAbrir, onNuevo, onBorrar, onCerrar, className }: Props) {
  return (
    <section aria-labelledby="titulo-historial" className={cn("flex min-h-0 flex-col bg-card", className)}>
      <div className="flex items-center gap-2 border-b border-border p-3">
        <History aria-hidden className="size-5 text-muted-foreground" />
        <h2 id="titulo-historial" className="flex-1 text-lg">
          Historial de reportes
        </h2>
        {onCerrar && (
          <Button variant="ghost" size="icon" onClick={onCerrar} aria-label="Cerrar historial">
            <X aria-hidden />
          </Button>
        )}
      </div>
      <div className="border-b border-border p-3">
        <Button variant="secondary" className="w-full" onClick={onNuevo}>
          <Plus aria-hidden /> Nuevo reporte
        </Button>
      </div>
      {lista.length === 0 ? (
        <p className="p-4 text-sm text-muted-foreground">
          Todavía no hay chats guardados. Cada reporte que envíes queda aquí, en este celular o computador.
        </p>
      ) : (
        <ul className="min-h-0 flex-1 divide-y divide-border overflow-y-auto">
          {lista.map((c) => (
            <li key={c.id} className={cn("flex items-stretch", c.id === actual && "bg-primary-soft shadow-[inset_3px_0_0_var(--color-foreground)]")}>
              <button
                type="button"
                onClick={() => onAbrir(c)}
                aria-current={c.id === actual ? "true" : undefined}
                className="flex min-h-14 min-w-0 flex-1 flex-col gap-1 px-3 py-2.5 text-left hover:bg-muted"
              >
                <span className="line-clamp-2 font-medium">{c.titulo}</span>
                <span className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                  <span className="dato">{fecha.format(new Date(c.actualizado_en))}</span>
                  <span>· {c.mensajes.length} mensajes</span>
                  {c.origen === "burbuja" && (
                    <span className="inline-flex items-center gap-1">
                      · <MessageCircle aria-hidden className="size-3.5" /> burbuja
                    </span>
                  )}
                </span>
                {c.hallazgos.length > 0 && (
                  <span className="flex flex-wrap gap-1">
                    {c.hallazgos.map((h) => (
                      <Badge key={h} variant="contorno" className="dato">
                        {h}
                      </Badge>
                    ))}
                  </span>
                )}
              </button>
              <Button variant="ghost" size="icon" className="m-1 self-center" onClick={() => onBorrar(c.id)} aria-label={`Borrar del historial: ${c.titulo}`}>
                <Trash2 aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
