"use client";

import { Button, cn } from "@trenoma/ui";
import { History } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PanelAgente, type DatosAgente } from "@/components/agente/panel";
import { HistorialChats, useHistorial } from "@/components/chat/historial-chats";
import { pendientesDe, totalPendientes } from "@/lib/agente/vista";
import { nuevoIdChat, type ChatGuardado } from "@/lib/chat/historial";
import { Chat } from "./chat";

/** El agente trabaja solo: lo suyo se actualiza seguido si está a la vista, y de vez en cuando si no. */
const REFRESCO_MS = { obra: 7_000, chat: 30_000 } as const;

/**
 * /reportar: el chat con el agente y, al lado, lo que el agente hace en la obra (3.28). En pantallas angostas son
 * dos vistas. El historial de chats va a la izquierda (escritorio) o en una ventana (celular).
 */
export function PantallaReportar({ nombre, obraId, persona, agente }: { nombre: string; obraId: string | null; persona: string; agente: DatosAgente }) {
  const router = useRouter();
  const [vista, setVista] = useState<"chat" | "obra">("chat");
  useEffect(() => {
    // Desde xl se ven las dos a la vez.
    const alLado = vista === "obra" || window.matchMedia("(min-width: 80rem)").matches;
    const reloj = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, REFRESCO_MS[alLado ? "obra" : "chat"]);
    return () => clearInterval(reloj);
  }, [router, vista]);
  const esperan = agente.vivo.vista ? totalPendientes(pendientesDe(agente.vivo.vista)) : 0;
  const { lista, borrar } = useHistorial(persona, obraId);
  const [chat, setChat] = useState<{ id: string; inicial?: ChatGuardado["mensajes"] }>(() => ({ id: nuevoIdChat() }));
  const [abierto, setAbierto] = useState(false);

  const abrir = (c: ChatGuardado) => {
    setChat({ id: c.id, inicial: c.mensajes });
    setAbierto(false);
  };
  const nuevo = () => {
    setChat({ id: nuevoIdChat() });
    setAbierto(false);
  };
  const quitar = (id: string) => {
    borrar(id);
    if (id === chat.id) nuevo();
  };
  const historial = (onCerrar?: () => void, className?: string) => (
    <HistorialChats lista={lista} actual={chat.id} onAbrir={abrir} onNuevo={nuevo} onBorrar={quitar} onCerrar={onCerrar} className={className} />
  );

  return (
    <div className="relative flex min-h-0 flex-1">
      {historial(undefined, "hidden w-80 shrink-0 border-r border-border lg:flex")}
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-center justify-between gap-2 px-3 pt-3 xl:hidden">
          <div role="group" aria-label="Qué ver" className="flex rounded-md border border-border-strong bg-card">
            {(["chat", "obra"] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={vista === v}
                onClick={() => setVista(v)}
                className={cn(
                  "flex h-11 items-center gap-1.5 px-4 font-semibold first:rounded-l-md last:rounded-r-md",
                  vista === v ? "bg-primary-soft text-primary-ink shadow-[inset_0_-2px_0_var(--color-foreground)]" : "text-muted-foreground hover:bg-muted",
                )}
              >
                {v === "chat" ? "Chat" : "En la obra"}
                {v === "obra" && esperan > 0 && (
                  <span className="dato rounded-sm bg-foreground px-1.5 text-sm text-background">
                    {esperan}
                    <span className="sr-only"> por atender</span>
                  </span>
                )}
              </button>
            ))}
          </div>
          <Button className={cn("h-11 lg:hidden", vista === "obra" && "invisible")} variant="secondary" size="md" onClick={() => setAbierto(true)} aria-expanded={abierto} aria-controls="ventana-historial">
            <History aria-hidden />
            {/* En 390 px no cabe junto a Chat / En la obra: queda el ícono y la cuenta. */}
            <span className="max-sm:sr-only">Historial</span>
            {lista.length > 0 ? ` (${lista.length})` : ""}
          </Button>
        </div>
        <div className={cn("min-h-0 flex-1 flex-col", vista === "chat" ? "flex" : "hidden xl:flex")}>
          <Chat
            key={chat.id}
            nombre={nombre}
            obraId={obraId}
            persona={persona}
            idChat={chat.id}
            inicial={chat.inicial}
            puedeDecidir={agente.puedeDecidir}
            enPausa={agente.vivo.vista ? !agente.vivo.vista.activo : false}
          />
        </div>
        <PanelAgente {...agente} className={cn("flex-1 xl:hidden", vista === "chat" && "hidden")} />
      </div>
      <PanelAgente {...agente} className="hidden w-[26rem] shrink-0 border-l border-border xl:block" />
      {abierto && (
        <div id="ventana-historial" role="dialog" aria-modal="true" aria-label="Historial de reportes" className="absolute inset-0 z-20 flex bg-background lg:hidden">
          {historial(() => setAbierto(false), "flex-1")}
        </div>
      )}
    </div>
  );
}
