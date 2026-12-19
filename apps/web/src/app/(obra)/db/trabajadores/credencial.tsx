"use client";

import type { CredencialNueva } from "@trenoma/contracts";
import { Button, cn } from "@trenoma/ui";
import { IdCard } from "lucide-react";
import { useState, useTransition } from "react";
import { estadoCredencial, qrActivacion, type EstadoCredencial } from "@/lib/plantilla/credencial";
import type { TrabajadorFila } from "@/lib/plantilla/reglas";
import { trazoQR } from "@/lib/whatsapp/api";
import { nuevaCredencial, quitarCredencial, type ResultadoCredencial } from "./acciones";

const MARGEN = 2;
const momento = (iso: string) =>
  new Date(iso).toLocaleString("es-CL", { timeZone: "America/Santiago", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hour12: false });

const QUE_HAY: Record<EstadoCredencial, string> = {
  sin_credencial: "Todavía no tiene credencial.",
  por_activar: "Tiene un código sin usar.",
  vencida: "Su código venció sin usarse.",
  activa: "Tiene su credencial activa en el celular.",
};

/** Entregar o anular la credencial con QR de un trabajador. */
export function CredencialTrabajador({ trabajador, obraId, alCerrar }: { trabajador: TrabajadorFila; obraId: string; alCerrar: () => void }) {
  const [nueva, setNueva] = useState<CredencialNueva | null>(null);
  const [aviso, setAviso] = useState<ResultadoCredencial | null>(null);
  const [ocupado, iniciar] = useTransition();
  const estado = estadoCredencial(trabajador.credencial, Date.now());
  const tiene = estado !== "sin_credencial";

  const correr = (accion: () => Promise<ResultadoCredencial>) =>
    iniciar(async () => {
      const r = await accion().catch((): ResultadoCredencial => ({ ok: false, mensaje: "No se sabe si quedó guardado. Revisa la señal y vuelve a intentar." }));
      if (r.ok) setNueva(r.credencial ?? null);
      setAviso(r.credencial ? null : r);
    });

  function crear() {
    if (estado === "activa" && !confirm(`¿Crear otra credencial para ${trabajador.nombre}? La del celular que usa ahora deja de servir.`)) return;
    correr(() => nuevaCredencial(obraId, trabajador.id));
  }

  return (
    <section aria-label={`Credencial de ${trabajador.nombre}`} className="flex flex-col gap-4 bg-muted p-4">
      {nueva ? (
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <CodigoActivacion codigo={nueva.codigo} />
          <div className="flex flex-col gap-2" role="status">
            <p>En la app MODUAR, {trabajador.nombre} elige «Activar mi credencial» y escanea este QR o escribe el código:</p>
            <p className="dato text-2xl font-semibold select-all">{nueva.codigo}</p>
            <p className="text-sm text-muted-foreground">
              Sirve una vez y en un solo celular, hasta el {momento(nueva.vence_en)}. Al cerrar no se vuelve a mostrar.
            </p>
          </div>
        </div>
      ) : (
        <p>
          {QUE_HAY[estado]}{" "}
          <span className="text-muted-foreground">Con ella muestra un QR en la entrada y queda marcada su llegada y su salida.</span>
        </p>
      )}
      <p role="status" className={cn("text-sm empty:hidden", aviso?.ok === false && "text-destructive")}>
        {aviso?.mensaje}
      </p>
      <div className="flex flex-wrap gap-2">
        {!nueva && (
          <Button variant="secondary" onClick={crear} disabled={ocupado}>
            <IdCard aria-hidden />
            {tiene ? "Crear otro código" : "Crear código"}
          </Button>
        )}
        <Button variant="ghost" onClick={alCerrar} disabled={ocupado}>
          Cerrar
        </Button>
        {tiene && !nueva && (
          <Button
            variant="destructive"
            className="ml-auto"
            disabled={ocupado}
            onClick={() => confirm(`¿Anular la credencial de ${trabajador.nombre}?`) && correr(() => quitarCredencial(obraId, trabajador.id))}
          >
            Anular credencial
          </Button>
        )}
      </div>
    </section>
  );
}

function CodigoActivacion({ codigo }: { codigo: string }) {
  const filas = qrActivacion(codigo);
  const lado = filas.length + MARGEN * 2;
  return (
    <svg
      role="img"
      aria-label="QR para activar la credencial en la app"
      viewBox={`${-MARGEN} ${-MARGEN} ${lado} ${lado}`}
      shapeRendering="crispEdges"
      className="aspect-square w-full max-w-48 shrink-0 rounded-md border border-border bg-card text-foreground"
    >
      <path d={trazoQR(filas)} fill="currentColor" />
    </svg>
  );
}
