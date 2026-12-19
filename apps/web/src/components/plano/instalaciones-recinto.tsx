"use client";

import { NOMBRE_ESPECIALIDAD_INSTALACION, type EspecialidadInstalacion, type InstalacionesEspecialidad, type Recinto } from "@trenoma/contracts";
import { Button, cn, PanelFlotante } from "@trenoma/ui";
import { X } from "lucide-react";
import { formatoM2 } from "../../lib/plano/geometria.ts";
import { formatoMetros } from "../../lib/plano/instalaciones.ts";

/** Muestra de color de cada especialidad, igual que en el panel de capas. */
const MUESTRA: Record<EspecialidadInstalacion, string> = {
  electrica: "bg-capa-electrica",
  sanitaria: "bg-capa-sanitaria",
  clima: "bg-capa-clima",
  gas: "bg-capa-gas",
};

export interface InstalacionesRecintoProps {
  recinto: Recinto;
  /** Lo que hay en el recinto, por especialidad (ver `instalacionesDelNivel`). */
  instalaciones: InstalacionesEspecialidad[];
  /** Capas prendidas: una especialidad con su capa apagada se muestra en gris. */
  visibles: Record<EspecialidadInstalacion, boolean>;
  onCerrar: () => void;
  className?: string;
}

/**
 * 3.25 · Ficha de un recinto con sus instalaciones eléctricas, sanitarias, de clima y de gas: los equipos que tiene
 * (luminarias, enchufes, WC…) y los metros de cada red que lo recorre (agua fría, alcantarillado…).
 */
export function InstalacionesRecinto({ recinto, instalaciones, visibles, onCerrar, className }: InstalacionesRecintoProps) {
  const nombre = recinto.nombre.split(" · ").at(-1) ?? recinto.nombre;
  return (
    <PanelFlotante className={cn("p-3", className)} role="dialog" aria-label={`Instalaciones de ${recinto.codigo} ${nombre}`}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="dato text-xs text-muted-foreground">
            {recinto.codigo} · {formatoM2(recinto.m2)}
          </p>
          <p className="font-semibold">{nombre}</p>
        </div>
        <Button variant="ghost" size="icon" aria-label="Cerrar instalaciones del recinto" onClick={onCerrar}>
          <X className="size-4" aria-hidden />
        </Button>
      </div>
      <p className="rotulo mt-2 text-muted-foreground">Instalaciones</p>
      {instalaciones.length === 0 ? (
        <p className="mt-1 text-sm text-muted-foreground">Este recinto no tiene instalaciones dibujadas en el plano.</p>
      ) : (
        <ul className="mt-1 space-y-2.5">
          {instalaciones.map((esp) => {
            const prendida = visibles[esp.especialidad];
            return (
              <li key={esp.especialidad} className={cn(!prendida && "text-muted-foreground")}>
                <p className="flex items-center gap-2 text-sm font-medium">
                  <span className={cn("size-3 shrink-0 rounded-[3px]", MUESTRA[esp.especialidad], !prendida && "opacity-30")} aria-hidden />
                  {NOMBRE_ESPECIALIDAD_INSTALACION[esp.especialidad]}
                  {!prendida && <span className="text-xs font-normal">· capa apagada</span>}
                </p>
                {esp.equipos.length > 0 && (
                  <p className="mt-0.5 pl-5 text-sm">
                    {esp.equipos.map((e, i) => (
                      <span key={e.tipo}>
                        {i > 0 && ", "}
                        {e.tipo}
                        {e.cantidad > 1 && <span className="dato text-muted-foreground"> ×{e.cantidad}</span>}
                      </span>
                    ))}
                  </p>
                )}
                {esp.redes.length > 0 && (
                  <p className="mt-0.5 pl-5 text-sm text-muted-foreground">
                    {esp.redes.map((r, i) => (
                      <span key={r.tipo}>
                        {i > 0 && ", "}
                        {r.tipo} <span className="dato">{formatoMetros(r.metros)}</span>
                      </span>
                    ))}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </PanelFlotante>
  );
}
