"use client";

import { useChat } from "@ai-sdk/react";
import { AgentePensando, Button, ComposerTerreno } from "@trenoma/ui";
import { DefaultChatTransport, type FileUIPart } from "ai";
import { RotateCcw } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { ErrorSubida, mensajeDeError, reducirFoto, RUTA_CHAT, subirFoto } from "@/lib/chat/cliente";
import type { MensajeObra, MetaMensaje } from "@/lib/chat/mensajes";
import { Mensaje } from "./mensaje";
import { SelectorFoto, type FotoElegida } from "./selector-foto";

interface ChatProps {
  nombre: string;
  /** Obra a la que va el reporte. null si todavía no se sabe (con Supabase, hasta que DATOS conecte la obra). */
  obraId: string | null;
}

/**
 * Chat de terreno: el capataz saca o elige una foto, escribe una frase y la envía.
 * La foto se sube primero (`/reportar/foto`) y el mensaje va con su URL a useChat (`/reportar/chat`).
 */
export function Chat({ nombre, obraId }: ChatProps) {
  const transporte = useMemo(() => new DefaultChatTransport<MensajeObra>({ api: RUTA_CHAT, body: { obra_id: obraId } }), [obraId]);
  const { messages, sendMessage, status, error, regenerate, clearError } = useChat<MensajeObra>({ transport: transporte });

  const [texto, setTexto] = useState("");
  const [foto, setFoto] = useState<FotoElegida | null>(null);
  const [selectorAbierto, setSelectorAbierto] = useState(false);
  const [subiendo, setSubiendo] = useState(false);
  const [errorFoto, setErrorFoto] = useState<string | null>(null);
  const final = useRef<HTMLDivElement>(null);

  const trabajando = status === "submitted" || status === "streaming";
  const ocupado = trabajando || subiendo || !obraId;
  const ultimo = messages.at(-1);
  const esperandoTexto = status === "submitted" || (status === "streaming" && ultimo?.role === "assistant" && !ultimo.parts.some((p) => p.type === "text"));

  useEffect(() => {
    final.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, status]);

  async function enviar() {
    const frase = texto.trim();
    if (!frase || ocupado) return;
    setErrorFoto(null);
    clearError();

    let files: FileUIPart[] | undefined;
    let metadata: MetaMensaje | undefined;
    if (foto) {
      setSubiendo(true);
      try {
        const reducida = await reducirFoto(foto.archivo);
        const subida = await subirFoto(reducida, obraId!);
        files = [{ type: "file", mediaType: reducida.type, url: subida.foto_url, filename: reducida.name }];
        metadata = { foto_id: subida.foto_id };
      } catch (e) {
        // La foto y la frase se quedan para reintentar.
        setErrorFoto(e instanceof ErrorSubida ? e.message : "No se pudo subir la foto. Revisa la señal y vuelve a intentar.");
        return;
      } finally {
        setSubiendo(false);
      }
    }
    setTexto("");
    setFoto(null);
    setSelectorAbierto(false);
    await sendMessage({ text: frase, files, metadata });
  }

  return (
    <div className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-6">
        {messages.length === 0 ? (
          <div className="my-auto">
            <h1 className="text-3xl">Hola, {nombre}. ¿Qué viste en terreno?</h1>
            <p className="mt-2">Saca una foto y cuenta en una frase qué pasa y dónde. Por ejemplo: “Se está pasando el agua en el baño del D-304”.</p>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {messages.map((m) => (
              <Mensaje key={m.id} mensaje={m} nombre={nombre} />
            ))}
            {esperandoTexto && (
              <div className="pl-10">
                <AgentePensando />
              </div>
            )}
          </div>
        )}
        <div ref={final} />
      </div>

      <div aria-live="polite">
        {!obraId && (
          <p role="status" className="px-4 pb-2 text-sm">
            Falta elegir la obra para reportar. Entra con <span className="dato">/reportar?obra=&lt;id&gt;</span> mientras se conecta la obra del usuario.
          </p>
        )}
        {subiendo && (
          <div className="px-4 pb-2">
            <AgentePensando texto="Subiendo la foto…" />
          </div>
        )}
        {errorFoto && (
          <p role="alert" className="px-4 pb-2 text-sm font-medium text-destructive">
            {errorFoto}
          </p>
        )}
        {error && !trabajando && (
          <div role="alert" className="flex items-center gap-2 px-4 pb-2">
            <p className="flex-1 text-sm font-medium text-destructive">{mensajeDeError(error)}</p>
            <Button variant="secondary" size="sm" onClick={() => regenerate()}>
              <RotateCcw aria-hidden /> Reintentar
            </Button>
          </div>
        )}
      </div>

      <SelectorFoto
        foto={foto}
        abierto={selectorAbierto}
        deshabilitado={subiendo}
        onElegir={(f) => {
          setFoto(f);
          setErrorFoto(null);
        }}
        onQuitar={() => setFoto(null)}
        onCerrar={() => setSelectorAbierto(false)}
      />
      <ComposerTerreno
        value={texto}
        onChange={setTexto}
        onSubmit={enviar}
        onFoto={() => setSelectorAbierto((a) => !a)}
        deshabilitado={ocupado}
        placeholder={foto ? "¿Qué pasa y dónde?" : "¿Qué viste en terreno?"}
      />
    </div>
  );
}
