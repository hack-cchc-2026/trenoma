"use client";

import { useChat } from "@ai-sdk/react";
import type { ZonaMarcada } from "@trenoma/contracts";
import { AgentePensando, Button, cn, ComposerTerreno } from "@trenoma/ui";
import { DefaultChatTransport, type FileUIPart } from "ai";
import { CirclePause, MapPin, RotateCcw, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { PedidoZona, VentanaZona } from "@/components/plano/elegir-zona";
import { almacenHistorial, type ChatGuardado } from "@/lib/chat/historial";
import { codigoDeError, ErrorSubida, mensajeDeError, reducirFoto, RUTA_CHAT, subirFoto } from "@/lib/chat/cliente";
import { fotoAntesDe, type MensajeObra, type MetaMensaje } from "@/lib/chat/mensajes";
import { etiquetaZona, NO_SE_DONDE, pideZona } from "@/lib/chat/zona";
import { Mensaje } from "./mensaje";
import { SelectorFoto, type FotoElegida } from "./selector-foto";

interface ChatProps {
  nombre: string;
  /** Obra a la que va el reporte. null si no hay: la página avisa antes de llegar aquí. */
  obraId: string | null;
  /** 3.24: id de la persona (token.sub), para su historial de chats en este navegador. */
  persona?: string;
  /** Id del chat: si ya está en el historial, se retoma con sus mensajes. */
  idChat?: string;
  inicial?: ChatGuardado["mensajes"];
  origen?: ChatGuardado["origen"];
  /** Versión chica, para la burbuja. */
  compacto?: boolean;
  /** La jefa de obra: ve el enlace a Aprobar bajo cada propuesta. */
  puedeDecidir?: boolean;
  /** El agente está pausado en esta obra: no recibe reportes, así que no se deja escribir. */
  enPausa?: boolean;
}

/** Texto que va con una foto enviada sin frase (el contrato acepta foto sola). */
const SOLO_FOTO = "Te mando una foto.";

/**
 * Chat de terreno: el capataz saca o elige una foto, escribe una frase y la envía.
 * 3.31: también marca la zona en el plano. El mapa sale al elegir la foto, y si el agente necesita el lugar.
 * La foto se sube primero (`/reportar/foto`) y el mensaje va con su URL a useChat (`/reportar/chat`).
 */
export function Chat({ nombre, obraId, persona, idChat, inicial, origen = "reportar", compacto = false, puedeDecidir = false, enPausa = false }: ChatProps) {
  const transporte = useMemo(() => new DefaultChatTransport<MensajeObra>({ api: RUTA_CHAT, body: { obra_id: obraId, mapa: true } }), [obraId]);
  const { messages, sendMessage, status, error, regenerate, clearError } = useChat<MensajeObra>({
    transport: transporte,
    ...(idChat ? { id: idChat } : {}),
    ...(inicial ? { messages: inicial } : {}),
  });

  const [texto, setTexto] = useState("");
  const [foto, setFoto] = useState<FotoElegida | null>(null);
  const [selectorAbierto, setSelectorAbierto] = useState(false);
  const [zona, setZona] = useState<ZonaMarcada | null>(null);
  const [mapaAbierto, setMapaAbierto] = useState(false);
  const [subiendo, setSubiendo] = useState(false);
  const [errorFoto, setErrorFoto] = useState<string | null>(null);
  const final = useRef<HTMLDivElement>(null);

  const trabajando = status === "submitted" || status === "streaming";
  const ocupado = trabajando || subiendo || !obraId || enPausa;
  const enPausaError = error ? codigoDeError(error) === "agente_en_pausa" : false;
  const ultimo = messages.at(-1);
  const faltaZona = status === "ready" && !!obraId && pideZona(ultimo);
  const esperandoTexto = status === "submitted" || (status === "streaming" && ultimo?.role === "assistant" && !ultimo.parts.some((p) => p.type === "text"));

  // 3.24: cada vez que el agente termina de responder, el chat queda en el historial.
  useEffect(() => {
    if (!persona || !idChat || status !== "ready" || messages.length === 0) return;
    almacenHistorial(persona, obraId).guardar(idChat, messages, origen);
  }, [persona, idChat, obraId, origen, status, messages]);

  useEffect(() => {
    final.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, status, faltaZona]);

  async function enviar() {
    const frase = texto.trim() || (foto ? SOLO_FOTO : "");
    if (!frase || ocupado) return;
    setErrorFoto(null);
    clearError();

    let files: FileUIPart[] | undefined;
    let metadata: MetaMensaje | undefined = zona ? { zona } : undefined;
    if (foto) {
      setSubiendo(true);
      try {
        const reducida = await reducirFoto(foto.archivo);
        const subida = await subirFoto(reducida, obraId!);
        files = [{ type: "file", mediaType: reducida.type, url: subida.foto_url, filename: reducida.name }];
        metadata = { ...metadata, foto_id: subida.foto_id };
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
    setZona(null);
    setSelectorAbierto(false);
    await sendMessage({ text: frase, files, metadata });
  }

  /** Responde con el mapa que mostró el agente. Lo que estaba escribiendo se queda. */
  function responderZona(marcada: ZonaMarcada | null) {
    if (ocupado) return;
    clearError();
    void sendMessage({
      text: marcada ? `Es en ${etiquetaZona(marcada)}.` : NO_SE_DONDE,
      metadata: { solo_zona: true, ...(marcada && { zona: marcada }) },
    });
  }

  return (
    <div className={cn("mx-auto flex min-h-0 w-full flex-1 flex-col", !compacto && "max-w-3xl")}>
      <div className={cn("flex min-h-0 flex-1 flex-col overflow-y-auto", compacto ? "px-3 py-4" : "px-4 py-6")}>
        {messages.length === 0 ? (
          <div className="my-auto">
            {compacto ? (
              <p className="text-lg font-semibold">Hola, {nombre}. ¿En qué te ayudo?</p>
            ) : (
              <h1 className="text-3xl">Hola, {nombre}. ¿Qué viste en terreno?</h1>
            )}
            <p className="mt-2">Saca una foto y cuenta en una frase qué pasa y dónde, o marca la zona en el plano. Por ejemplo: “Se está pasando el agua en el baño del D-204”.</p>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {messages.map((m, i) => (
              <Mensaje
                key={m.id}
                mensaje={m}
                nombre={nombre}
                fotoPrevia={m.role === "assistant" ? fotoAntesDe(messages, i) : undefined}
                puedeDecidir={puedeDecidir}
                obraId={obraId}
              />
            ))}
            {faltaZona && <PedidoZona key={ultimo!.id} obraId={obraId!} deshabilitado={ocupado} onUsar={responderZona} onNoSe={() => responderZona(null)} />}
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
            No hay una construcción donde reportar. Elige una en Proyectos.
          </p>
        )}
        {enPausa && obraId && (
          <p role="status" className="mx-4 mb-2 flex items-start gap-2 rounded-md border border-border-strong bg-muted px-3 py-2 text-sm font-medium">
            <CirclePause className="mt-0.5 size-4 shrink-0" aria-hidden />
            {puedeDecidir
              ? "El agente está en pausa en esta obra. Reanúdalo en Registro para recibir reportes."
              : "El agente está en pausa: la jefa de obra tiene que reanudarlo en Registro antes de que puedas reportar."}
          </p>
        )}
        {foto && !texto.trim() && !ocupado && (
          <div className="flex flex-wrap items-center gap-2 px-4 pb-2">
            <p className="flex-1 text-sm">Para enviar, escribe en una frase qué pasa y dónde. O manda la foto sola:</p>
            <Button variant="secondary" size="md" onClick={() => void enviar()}>
              Enviar solo la foto
            </Button>
          </div>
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
            <p className="flex-1 text-sm font-medium text-destructive">
              {enPausaError ? "El agente está en pausa: este reporte no se procesó. Cuando lo reanuden en Registro, envíalo de nuevo." : mensajeDeError(error)}
            </p>
            {/* En pausa, reintentar falla igual. */}
            {!enPausaError && (
              <Button variant="secondary" size="md" onClick={() => regenerate()}>
                <RotateCcw aria-hidden /> Reintentar
              </Button>
            )}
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
          if (!zona && obraId && !enPausa) setMapaAbierto(true);
        }}
        onQuitar={() => setFoto(null)}
        onCerrar={() => setSelectorAbierto(false)}
      />
      {obraId && !faltaZona && !enPausa && (
        <div className="flex items-center gap-1 border-t border-border bg-card px-3 py-2">
          <Button variant="secondary" className="min-w-0 shrink" disabled={subiendo} onClick={() => setMapaAbierto(true)} aria-label={zona ? `Cambiar la zona marcada, ${etiquetaZona(zona)}` : undefined}>
            <MapPin aria-hidden />
            {zona ? <span className="dato truncate">{etiquetaZona(zona)}</span> : "Marcar zona en el plano"}
          </Button>
          {zona && (
            <Button variant="ghost" size="icon" disabled={subiendo} onClick={() => setZona(null)} aria-label="Quitar la zona marcada">
              <X aria-hidden />
            </Button>
          )}
        </div>
      )}
      {mapaAbierto && obraId && (
        <VentanaZona
          obraId={obraId}
          valor={zona}
          onUsar={(z) => {
            setZona(z);
            setMapaAbierto(false);
          }}
          onCerrar={() => setMapaAbierto(false)}
        />
      )}
      <ComposerTerreno
        value={texto}
        onChange={setTexto}
        onSubmit={enviar}
        onFoto={() => setSelectorAbierto((a) => !a)}
        deshabilitado={ocupado}
        placeholder={zona ? "¿Qué pasa ahí?" : foto ? "¿Qué pasa y dónde?" : "¿Qué viste en terreno?"}
      />
    </div>
  );
}
