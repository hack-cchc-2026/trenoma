"use client";

import type { VinculoWhatsApp } from "@trenoma/contracts";
import { Button } from "@trenoma/ui";
import { useEffect, useState, useTransition } from "react";
import { celularLegible, SIN_RED_WHATSAPP, trazoQR, type AccionVinculo } from "@/lib/whatsapp/api";
import { moverVinculo, type ResultadoVinculo } from "./acciones-whatsapp";

const CADA_MS = 3000;
/** Margen claro alrededor del QR: sin él, muchas cámaras no lo leen. */
const MARGEN = 4;

const pedir = (accion: AccionVinculo): Promise<ResultadoVinculo> => moverVinculo(accion).catch(() => ({ ok: false, mensaje: SIN_RED_WHATSAPP }));

function CodigoQR({ filas }: { filas: string[] }) {
  const lado = filas.length + MARGEN * 2;
  return (
    <svg
      role="img"
      aria-label="QR para vincular el WhatsApp de la empresa"
      viewBox={`${-MARGEN} ${-MARGEN} ${lado} ${lado}`}
      shapeRendering="crispEdges"
      className="aspect-square w-full max-w-72 rounded-md border border-border bg-card text-foreground"
    >
      <path d={trazoQR(filas)} fill="currentColor" />
    </svg>
  );
}

/** El número de WhatsApp de la empresa: la jefa de obra lo vincula escaneando un QR. */
export function VincularWhatsApp({ inicial, alCambiar }: { inicial: VinculoWhatsApp; alCambiar: (vinculo: VinculoWhatsApp) => void }) {
  const [vinculo, setVinculo] = useState(inicial);
  const [error, setError] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [ocupado, iniciar] = useTransition();
  const { estado } = vinculo;
  const enEspera = estado === "vinculando" || estado === "reconectando";

  function recibir(r: ResultadoVinculo) {
    setError(r.ok ? null : r.mensaje);
    // También si falló: una copia nueva hace que se vuelva a preguntar en unos segundos.
    setVinculo((v) => (r.ok ? r.vinculo : { ...v }));
    if (r.ok) alCambiar(r.vinculo);
  }

  function mover(accion: AccionVinculo) {
    setConfirmando(false);
    iniciar(async () => recibir(await pedir(accion)));
  }

  // El QR cambia cada pocos segundos, y al escanearlo la pantalla pasa sola a "conectado".
  useEffect(() => {
    if (!enEspera || ocupado) return;
    let vigente = true;
    const espera = setTimeout(async () => {
      const r = await pedir("ver");
      if (vigente) recibir(r);
    }, CADA_MS);
    return () => {
      vigente = false;
      clearTimeout(espera);
    };
    // Cada respuesta cambia `vinculo`, y con eso se programa la siguiente.
  }, [vinculo, ocupado]);

  return (
    <div className="flex flex-col gap-3 rounded-md border border-border p-3">
      <h3 className="text-lg">Número de la empresa</h3>

      {estado === "sin_vincular" && (
        <>
          <p>
            Vincula el WhatsApp que va a atender el agente. Usa un número solo para esto, no el tuyo: le va a responder a quien le escriba.
          </p>
          {vinculo.aviso && (
            <p role="status" className="text-muted-foreground">
              {vinculo.aviso}
            </p>
          )}
          <Button variant="secondary" className="self-start" onClick={() => mover("vincular")} disabled={ocupado}>
            {ocupado ? "Preparando el QR…" : "Vincular número"}
          </Button>
        </>
      )}

      {estado === "vinculando" && (
        <>
          <ol className="flex list-decimal flex-col gap-1 pl-5">
            <li>Abre WhatsApp en el celular de la empresa.</li>
            <li>Entra a Dispositivos vinculados y toca Vincular un dispositivo.</li>
            <li>Escanea este QR. Si estás en ese mismo celular, abre esta página en otra pantalla.</li>
          </ol>
          {vinculo.qr ? <CodigoQR filas={vinculo.qr} /> : <p role="status">Preparando el QR…</p>}
          <Button variant="ghost" className="self-start" onClick={() => mover("desvincular")} disabled={ocupado}>
            Cancelar
          </Button>
        </>
      )}

      {(estado === "conectado" || estado === "reconectando") && (
        <>
          <p role="status">
            {estado === "conectado" ? (
              <>
                Conectado: <span className="dato">{celularLegible(vinculo.numero)}</span>
              </>
            ) : (
              "El número está vinculado, pero ahora no tiene conexión. Se reconecta solo."
            )}
          </p>
          {confirmando ? (
            <div className="flex flex-col gap-2">
              <p>Tu equipo no va a poder reportar por WhatsApp hasta que vincules otro número.</p>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" onClick={() => mover("desvincular")} disabled={ocupado}>
                  Desvincular
                </Button>
                <Button variant="ghost" onClick={() => setConfirmando(false)} disabled={ocupado}>
                  Cancelar
                </Button>
              </div>
            </div>
          ) : (
            <Button variant="ghost" className="self-start" onClick={() => setConfirmando(true)} disabled={ocupado}>
              {ocupado ? "Desvinculando…" : "Desvincular número"}
            </Button>
          )}
        </>
      )}

      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
