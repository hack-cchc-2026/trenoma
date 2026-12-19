"use client";

import { Button } from "@trenoma/ui";
import { History } from "lucide-react";
import { useState } from "react";
import { HistorialChats, useHistorial } from "@/components/chat/historial-chats";
import { nuevoIdChat, type ChatGuardado } from "@/lib/chat/historial";
import { Chat } from "./chat";

/** /reportar con el historial de chats al lado (escritorio) o en una ventana (celular). */
export function PantallaReportar({ nombre, obraId, persona }: { nombre: string; obraId: string | null; persona: string }) {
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
        <div className="flex justify-end px-3 pt-3 lg:hidden">
          <Button variant="secondary" size="sm" onClick={() => setAbierto(true)} aria-expanded={abierto} aria-controls="ventana-historial">
            <History aria-hidden /> Historial{lista.length > 0 ? ` (${lista.length})` : ""}
          </Button>
        </div>
        <Chat key={chat.id} nombre={nombre} obraId={obraId} persona={persona} idChat={chat.id} inicial={chat.inicial} />
      </div>
      {abierto && (
        <div id="ventana-historial" role="dialog" aria-modal="true" aria-label="Historial de reportes" className="absolute inset-0 z-20 flex bg-background lg:hidden">
          {historial(() => setAbierto(false), "flex-1")}
        </div>
      )}
    </div>
  );
}
