"use client";

import { ComposerTerreno } from "@trenoma/ui";
import { useState } from "react";

/** Chat vacío. La tarea 1.5 lo conecta con useChat del AI SDK y la subida de foto. */
export function Chat({ nombre }: { nombre: string }) {
  const [texto, setTexto] = useState("");
  return (
    <div className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col justify-center overflow-y-auto px-4 py-6">
        <h1 className="text-3xl">Hola, {nombre}. ¿Qué viste en terreno?</h1>
        <p className="mt-2">Saca una foto y cuenta en una frase qué pasa y dónde.</p>
      </div>
      <p role="status" className="px-4 pb-2 text-sm">
        Todavía no se puede enviar: falta conectar al agente.
      </p>
      <ComposerTerreno value={texto} onChange={setTexto} onSubmit={() => {}} deshabilitado />
    </div>
  );
}
