"use client";

import type { CapaPlanoId, Hallazgo, Plano } from "@trenoma/contracts";
import {
  Badge,
  Button,
  CapaToggle,
  cn,
  EstadoBadge,
  ORDEN_PRIORIDAD,
  PanelFlotante,
  PRIORIDAD,
  SemaforoBadge,
  SemaforoIcono,
  VistaSelector,
  type CapaVisible,
} from "@trenoma/ui";
import { Layers, X } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  abiertosPorNivel,
  contarElementos,
  hallazgosDelNivel,
  largoEscala,
  nivelesOrdenados,
  nivelInicial,
  semaforoPorRecinto,
} from "../../lib/plano/geometria.ts";
import { PlanoSvg } from "./plano-svg.tsx";

export type CapasVisor = Record<CapaPlanoId | "hallazgos", boolean>;

const CAPAS: CapaVisible[] = ["arquitectura", "estructura", "electrica", "sanitaria", "clima", "hallazgos"];
const TODAS: CapasVisor = { arquitectura: true, estructura: true, electrica: true, sanitaria: true, clima: true, hallazgos: true };

/** Lo que el visor comparte con la vista 3D, para que las dos muestren lo mismo. */
export interface EstadoVisor {
  plano: Plano;
  nivel: number;
  capas: CapasVisor;
  hallazgos: Hallazgo[];
  seleccionado: string | null;
  onSeleccionar: (id: string | null) => void;
}

export interface VisorPlanoProps {
  plano: Plano;
  /** Hallazgos de la obra. Se dibujan los abiertos (propuesto, aprobado, modificado). */
  hallazgos?: Hallazgo[];
  capasIniciales?: Partial<CapasVisor>;
  /**
   * Vista 3D (tarea 1.7). Si viene, aparece el selector 2D / 3D y recibe el mismo
   * piso, capas y hallazgo seleccionado que el 2D.
   */
  vista3d?: (estado: EstadoVisor) => ReactNode;
  /** Se llama al tocar un hallazgo en el plano (o null al soltarlo). */
  onSeleccionarHallazgo?: (hallazgo: Hallazgo | null) => void;
  /** Aviso arriba del lienzo, por ejemplo "Mostrando plano de ejemplo". */
  aviso?: ReactNode;
  className?: string;
}

/**
 * Visor del plano 2D: un piso a la vez, capas que se prenden y apagan,
 * hallazgos por zona con semáforo. Funciona solo con un `Plano` del contrato.
 */
export function VisorPlano({
  plano,
  hallazgos = [],
  capasIniciales,
  vista3d,
  onSeleccionarHallazgo,
  aviso,
  className,
}: VisorPlanoProps) {
  const [nivel, setNivel] = useState(() => nivelInicial(plano, hallazgos));
  const [capas, setCapas] = useState<CapasVisor>({ ...TODAS, ...capasIniciales });
  const [seleccionado, setSeleccionado] = useState<string | null>(null);
  const [vista, setVista] = useState<"2d" | "3d">("2d");
  const [panelAbierto, setPanelAbierto] = useState(false);

  // Otro plano: vuelve al piso inicial y suelta la selección.
  useEffect(() => {
    setNivel(nivelInicial(plano, hallazgos));
    setSeleccionado(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plano.id]);

  const niveles = useMemo(() => nivelesOrdenados(plano), [plano]);
  const { marcadores, sinUbicar } = useMemo(() => hallazgosDelNivel(plano, hallazgos, nivel), [plano, hallazgos, nivel]);
  const semaforoZonas = useMemo(() => semaforoPorRecinto(marcadores), [marcadores]);
  const porNivel = useMemo(() => abiertosPorNivel(plano, hallazgos), [plano, hallazgos]);
  const cuenta = useMemo(() => contarElementos(plano, nivel), [plano, nivel]);
  const escala = largoEscala(plano.ancho);
  const nivelActual = niveles.find((n) => n.numero === nivel);
  const elegido = hallazgos.find((h) => h.id === seleccionado) ?? null;

  const seleccionar = (id: string | null) => {
    setSeleccionado(id);
    onSeleccionarHallazgo?.(hallazgos.find((h) => h.id === id) ?? null);
  };
  const estado: EstadoVisor = { plano, nivel, capas, hallazgos, seleccionado, onSeleccionar: seleccionar };

  return (
    <div className={cn("fondo-plano relative h-full min-h-[520px] overflow-hidden rounded-lg border border-border", className)}>
      {vista === "3d" && vista3d ? (
        <div className="absolute inset-0">{vista3d(estado)}</div>
      ) : (
        <PlanoSvg
          plano={plano}
          nivel={nivel}
          capas={capas}
          marcadores={marcadores}
          semaforoZonas={semaforoZonas}
          seleccionado={seleccionado}
          onSeleccionar={seleccionar}
          escala={escala}
          className="absolute inset-0 m-auto h-full w-full px-3 pt-36 pb-24 sm:pt-6 sm:pr-6 sm:pb-20 sm:pl-72"
        />
      )}

      <PanelFlotante className="absolute top-3 left-3 w-[calc(100%-1.5rem)] p-2 sm:w-64">
        <div className="flex items-center justify-between gap-2 px-1.5 pb-2">
          <p className="rotulo text-muted-foreground">Piso</p>
          {vista3d && <VistaSelector value={vista} onChange={setVista} />}
        </div>
        <div role="radiogroup" aria-label="Piso del plano" className="flex flex-wrap gap-1 px-0.5">
          {niveles.map((n) => {
            const abiertos = porNivel.get(n.numero) ?? 0;
            const activo = n.numero === nivel;
            return (
              <button
                key={n.numero}
                type="button"
                role="radio"
                aria-checked={activo}
                onClick={() => {
                  setNivel(n.numero);
                  seleccionar(null);
                }}
                className={cn(
                  "flex min-h-11 items-center gap-1.5 rounded-md border px-3 text-sm font-medium transition-colors",
                  activo ? "border-foreground bg-foreground text-background" : "border-border bg-card hover:bg-muted",
                )}
              >
                {n.nombre}
                {abiertos > 0 && (
                  <span className={cn("dato rounded-sm px-1 text-xs", activo ? "bg-background/20" : "bg-muted")}>{abiertos}</span>
                )}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          aria-expanded={panelAbierto}
          aria-controls="capas-plano"
          onClick={() => setPanelAbierto((a) => !a)}
          className="mt-2 flex min-h-11 w-full items-center gap-2 rounded-md px-2.5 text-sm font-medium hover:bg-muted sm:hidden"
        >
          <Layers className="size-4" aria-hidden />
          {panelAbierto ? "Ocultar capas" : "Ver capas"}
        </button>

        <div id="capas-plano" className={cn("mt-2 border-t border-border pt-2", !panelAbierto && "hidden sm:block")}>
          <p className="rotulo px-1.5 pb-1 text-muted-foreground">Capas</p>
          {CAPAS.map((c) => (
            <CapaToggle
              key={c}
              capa={c}
              activa={capas[c]}
              onChange={(activa) => setCapas((s) => ({ ...s, [c]: activa }))}
              cantidad={c === "hallazgos" ? marcadores.length : cuenta[c]}
            />
          ))}
          {sinUbicar.length > 0 && (
            <p className="px-2.5 pt-1 text-xs text-muted-foreground">
              {sinUbicar.length === 1 ? "1 hallazgo sin ubicar" : `${sinUbicar.length} hallazgos sin ubicar`} en el plano
            </p>
          )}
        </div>
      </PanelFlotante>

      <div className="absolute top-3 right-3 hidden max-w-56 flex-col items-end gap-1.5 text-right sm:flex">
        {!plano.validado && <p className="rotulo text-muted-foreground">Propuesta · validar con profesional</p>}
        {aviso && <div className="text-xs text-muted-foreground">{aviso}</div>}
      </div>

      {elegido ? (
        <PanelFlotante
          className="absolute right-3 bottom-3 left-3 p-3 sm:left-auto sm:w-80"
          role="dialog"
          aria-label={`Hallazgo ${elegido.codigo}`}
        >
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <p className="dato text-xs text-muted-foreground">
                {elegido.codigo} · {elegido.zona?.codigo ?? "sin zona"}
              </p>
              <p className="font-semibold">{elegido.tipo}</p>
            </div>
            <Button variant="ghost" size="icon" aria-label="Cerrar detalle" onClick={() => seleccionar(null)}>
              <X className="size-4" aria-hidden />
            </Button>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <SemaforoBadge prioridad={elegido.prioridad} />
            <EstadoBadge estado={elegido.estado} />
          </div>
          {elegido.zona && <p className="mt-2 text-sm">{elegido.zona.nombre}</p>}
          {elegido.texto && <p className="mt-1 text-sm text-muted-foreground">“{elegido.texto}”</p>}
        </PanelFlotante>
      ) : (
        <PanelFlotante className="absolute right-3 bottom-3 flex items-center gap-3 px-3 py-2">
          {ORDEN_PRIORIDAD.map((p) => (
            <span key={p} className="flex items-center gap-1.5 text-xs font-medium">
              <SemaforoIcono prioridad={p} className="size-3" /> {PRIORIDAD[p].plazo}
            </span>
          ))}
          <Badge variant="contorno" className="dato">
            {nivelActual?.nombre}
          </Badge>
        </PanelFlotante>
      )}

      {!plano.validado && (
        <p className="rotulo absolute bottom-16 left-3 text-muted-foreground sm:hidden">Propuesta · validar con profesional</p>
      )}
    </div>
  );
}
