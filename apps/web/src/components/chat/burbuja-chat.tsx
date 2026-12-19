"use client";

import { Button, cn } from "@trenoma/ui";
import { History, MessageCircle, Plus, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Chat } from "@/app/(obra)/reportar/chat";
import { nuevoIdChat } from "@/lib/chat/historial";

interface Props {
  nombre: string;
  obraId: string | null;
  persona: string;
  /** La jefa de obra ve el enlace a Aprobar bajo cada propuesta. */
  puedeDecidir?: boolean;
}

/**
 * 3.24 · Burbuja con el chat del agente en todas las pantallas de la obra: reportar algo o preguntar
 * por la obra (hallazgos, vencidos, cuadrillas) sin dejar lo que se está viendo. En /reportar no sale,
 * porque esa pantalla ya es el chat. Lo que se habla aquí queda en el historial de Reportar.
 */
export function BurbujaChat({ nombre, obraId, persona, puedeDecidir = false }: Props) {
  const ruta = usePathname();
  const [abierta, setAbierta] = useState(false);
  const [idChat, setIdChat] = useState(nuevoIdChat);
  const panel = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!abierta) return;
    const cerrarConEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setAbierta(false);
        boton.current?.focus();
      }
    };
    window.addEventListener("keydown", cerrarConEsc);
    panel.current?.querySelector<HTMLTextAreaElement>("textarea")?.focus();
    return () => window.removeEventListener("keydown", cerrarConEsc);
  }, [abierta]);

  if (ruta === "/reportar" || ruta.startsWith("/reportar/")) return null;

  const enPlano = ruta === "/plano" || ruta.startsWith("/plano/");
  const abajo = "bottom-[calc(4.5rem+env(safe-area-inset-bottom))] md:bottom-5";
  return (
    <>
      <div
        ref={panel}
        id="burbuja-chat"
        role="dialog"
        aria-label="Chat con el agente"
        hidden={!abierta}
        className={cn(
          "fixed right-3 z-40 flex h-[min(36rem,calc(100dvh-9rem))] w-[min(26rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-lg border border-border-strong bg-background md:right-5",
          abajo,
          !abierta && "hidden",
        )}
      >
        <div className="flex items-center gap-1 border-b border-border bg-card px-3 py-2">
          <MessageCircle aria-hidden className="size-5 text-muted-foreground" />
          <p className="flex-1 font-semibold">Agente de la obra</p>
          <Button variant="ghost" size="icon" onClick={() => setIdChat(nuevoIdChat())} aria-label="Nuevo chat">
            <Plus aria-hidden />
          </Button>
          <Link href="/reportar" onClick={() => setAbierta(false)} className="inline-flex size-11 items-center justify-center rounded-md hover:bg-muted" aria-label="Ver historial de chats">
            <History aria-hidden className="size-5" />
          </Link>
          <Button variant="ghost" size="icon" onClick={() => setAbierta(false)} aria-label="Cerrar chat">
            <X aria-hidden />
          </Button>
        </div>
        <Chat key={idChat} nombre={nombre} obraId={obraId} persona={persona} idChat={idChat} origen="burbuja" compacto puedeDecidir={puedeDecidir} />
      </div>
      <button
        ref={boton}
        type="button"
        onClick={() => setAbierta((a) => !a)}
        aria-expanded={abierta}
        aria-controls="burbuja-chat"
        aria-label={abierta ? "Cerrar chat con el agente" : "Abrir chat con el agente"}
        className={cn(
          "fixed right-3 z-40 flex size-14 items-center justify-center rounded-lg border border-foreground bg-primary text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground md:right-5",
          abajo,
          abierta && "hidden",
          // En el celular, en el plano taparía la ficha del hallazgo y el semáforo: el chat sigue en Reportar.
          enPlano && "max-md:hidden",
        )}
      >
        <MessageCircle aria-hidden className="size-6" />
      </button>
    </>
  );
}
