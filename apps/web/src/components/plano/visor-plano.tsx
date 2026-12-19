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
import type { Prioridad } from "@trenoma/contracts";
import { AlarmClock, Eye, EyeOff, House, Layers, X } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  abiertosPorNivel,
  contarElementos,
  hallazgosDelNivel,
  largoEscala,
  nivelesDeAbajo,
  nivelesOrdenados,
  nivelInicial,
  semaforoPorRecinto,
  type Marco,
} from "../../lib/plano/geometria.ts";
import {
  contarPorPrioridad,
  etiquetaServicio,
  filtrarPorSemaforo,
  nivelDelHallazgo,
  nivelDeServicio,
  TODAS_PRIORIDADES,
  type FiltroSemaforo,
} from "../../lib/plano/semaforo.ts";
import { ultimoNivel } from "../../lib/plano/escena3d.ts";
import { hayInstalaciones, instalacionesDelNivel, ubicacionesDelNivel } from "../../lib/plano/instalaciones.ts";
import { InstalacionesRecinto } from "./instalaciones-recinto.tsx";
import { PlanoSvg } from "./plano-svg.tsx";

export type CapasVisor = Record<CapaPlanoId | "hallazgos", boolean>;

const CAPAS: CapaVisible[] = ["arquitectura", "estructura", "electrica", "sanitaria", "gas", "clima", "hallazgos"];
const TODAS: CapasVisor = { arquitectura: true, estructura: true, electrica: true, sanitaria: true, clima: true, gas: true, hallazgos: true };

/** Lo que el visor comparte con la vista 3D, para que las dos muestren lo mismo. */
export interface EstadoVisor {
  plano: Plano;
  nivel: number;
  capas: CapasVisor;
  /** Dibujar los pisos de abajo como referencia (gris y punteado). */
  conAbajo: boolean;
  /** Dibujar el techo sobre el último piso (solo en 3D). */
  conTecho: boolean;
  /** Área en metros que se encuadra, igual para todos los planos que se pueden elegir (ver `VisorPlanoProps.marco`). */
  marco?: Marco;
  hallazgos: Hallazgo[];
  seleccionado: string | null;
  onSeleccionar: (id: string | null) => void;
  /** 3.25 · Recinto elegido para ver sus instalaciones (null si ninguno). */
  recintoElegido?: string | null;
  onElegirRecinto?: (id: string | null) => void;
  /** 3.25 · Recintos donde está cada instalación del piso. */
  ubicaciones?: Map<string, string[]>;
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
  /**
   * Hallazgo elegido desde fuera, por ejemplo en la lista del día (tarea 2.3). Al cambiar, el visor va a su
   * piso, prende la capa de hallazgos y su color del semáforo, y abre su detalle.
   */
  seleccionado?: string | null;
  /** Va al final del detalle del hallazgo elegido: solución y acciones. */
  detalle?: (hallazgo: Hallazgo) => ReactNode;
  /** Aviso arriba del lienzo, por ejemplo "Mostrando plano de ejemplo". */
  aviso?: ReactNode;
  /**
   * Área en metros que se dibuja, la misma para todos los planos que se pueden elegir (por ejemplo, los de
   * ejemplo). Así un plano de 10 m se ve más chico que uno de 17 m: la escala no cambia al cambiar de plano.
   * Dentro de un plano todos los pisos ya comparten escala.
   */
  marco?: Marco;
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
  seleccionado: pedido,
  detalle,
  aviso,
  marco,
  className,
}: VisorPlanoProps) {
  const [nivel, setNivel] = useState(() => nivelInicial(plano, hallazgos));
  const [capas, setCapas] = useState<CapasVisor>({ ...TODAS, ...capasIniciales });
  const [seleccionado, setSeleccionado] = useState<string | null>(null);
  const [vista, setVista] = useState<"2d" | "3d">("2d");
  const [panelAbierto, setPanelAbierto] = useState(false);
  const [filtro, setFiltro] = useState<FiltroSemaforo>({ ...TODAS_PRIORIDADES });
  const [conAbajo, setConAbajo] = useState(true);
  const [conTecho, setConTecho] = useState(true);
  const [recintoElegido, setRecintoElegido] = useState<string | null>(null);

  // Otro plano: vuelve al piso inicial y suelta la selección.
  useEffect(() => {
    setNivel(nivelInicial(plano, hallazgos));
    setSeleccionado(null);
    setRecintoElegido(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plano.id]);

  // Elegido desde fuera (lista del día): su piso, la capa de hallazgos y su color prendidos.
  useEffect(() => {
    if (pedido === undefined || pedido === seleccionado) return;
    const h = pedido ? hallazgos.find((x) => x.id === pedido) : undefined;
    if (!h) {
      setSeleccionado(null);
      return;
    }
    const n = nivelDelHallazgo(plano, h);
    if (n !== null) setNivel(n);
    setCapas((c) => (c.hallazgos ? c : { ...c, hallazgos: true }));
    setFiltro((f) => (f[h.prioridad] ? f : { ...f, [h.prioridad]: true }));
    setSeleccionado(h.id);
    setRecintoElegido(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pedido]);

  // Lo que se ve en el plano, 2D y 3D por igual: solo los colores prendidos del semáforo.
  const visibles = useMemo(() => filtrarPorSemaforo(hallazgos, filtro), [hallazgos, filtro]);
  const niveles = useMemo(() => nivelesOrdenados(plano), [plano]);
  const { marcadores, sinUbicar } = useMemo(() => hallazgosDelNivel(plano, visibles, nivel), [plano, visibles, nivel]);
  const semaforoZonas = useMemo(() => semaforoPorRecinto(marcadores), [marcadores]);
  const porNivel = useMemo(() => abiertosPorNivel(plano, visibles), [plano, visibles]);
  // Conteo por color del piso, con todos los colores: así se ve cuántos hay aunque uno esté apagado.
  const cuentaColores = useMemo(
    () => contarPorPrioridad(hallazgosDelNivel(plano, hallazgos, nivel).marcadores.map((m) => m.hallazgo)),
    [plano, hallazgos, nivel],
  );
  const cuenta = useMemo(() => contarElementos(plano, nivel), [plano, nivel]);
  const escala = largoEscala(Math.max(plano.ancho, marco?.ancho ?? 0));
  const nivelActual = niveles.find((n) => n.numero === nivel);
  const abajo = useMemo(() => nivelesDeAbajo(plano, nivel), [plano, nivel]);
  // El techo solo existe en 3D y sobre el último piso con recintos.
  const hayTecho = vista === "3d" && !!vista3d && ultimoNivel(plano) === nivel;
  const elegido = hallazgos.find((h) => h.id === seleccionado) ?? null;
  // 3.25 · Instalaciones del piso: dónde está cada una y qué hay en cada recinto.
  const ubicaciones = useMemo(() => ubicacionesDelNivel(plano, nivel), [plano, nivel]);
  const porRecinto = useMemo(() => instalacionesDelNivel(plano, nivel), [plano, nivel]);
  const conInstalaciones = useMemo(() => hayInstalaciones(plano, nivel), [plano, nivel]);
  const recinto = recintoElegido ? plano.recintos.find((r) => r.id === recintoElegido && r.nivel === nivel) ?? null : null;

  const seleccionar = (id: string | null) => {
    setSeleccionado(id);
    if (id) setRecintoElegido(null);
    onSeleccionarHallazgo?.(hallazgos.find((h) => h.id === id) ?? null);
  };
  const elegirRecinto = (id: string | null) => {
    setRecintoElegido(id);
    if (id && seleccionado) seleccionar(null);
  };
  const alternarColor = (p: Prioridad) => {
    const prendido = !filtro[p];
    setFiltro({ ...filtro, [p]: prendido });
    if (!prendido && elegido?.prioridad === p) seleccionar(null);
  };
  const estado: EstadoVisor = {
    plano,
    nivel,
    capas,
    conAbajo,
    conTecho,
    marco,
    hallazgos: visibles,
    seleccionado,
    onSeleccionar: seleccionar,
    recintoElegido: recinto?.id ?? null,
    onElegirRecinto: elegirRecinto,
    ubicaciones,
  };
  const servicio = elegido && elegido.estado !== "cerrado" && elegido.estado !== "rechazado" ? nivelDeServicio(elegido) : null;

  return (
    <div className={cn("fondo-plano relative h-full min-h-[520px] overflow-hidden rounded-lg border border-border", className)}>
      {vista === "3d" && vista3d ? (
        <div className="absolute inset-0">{vista3d(estado)}</div>
      ) : (
        <PlanoSvg
          plano={plano}
          nivel={nivel}
          capas={capas}
          conAbajo={conAbajo}
          marcadores={marcadores}
          semaforoZonas={semaforoZonas}
          seleccionado={seleccionado}
          onSeleccionar={seleccionar}
          escala={escala}
          marco={marco}
          recintoElegido={recinto?.id ?? null}
          onElegirRecinto={elegirRecinto}
          ubicaciones={ubicaciones}
          className="absolute inset-0 m-auto h-full w-full px-3 pt-36 pb-28 sm:pt-6 sm:pr-6 sm:pb-28 sm:pl-72"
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
                  setRecintoElegido(null);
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
          {abajo.length > 0 && (
            <button
              type="button"
              role="switch"
              aria-checked={conAbajo}
              onClick={() => setConAbajo((v) => !v)}
              className={cn(
                "flex min-h-11 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-sm transition-colors hover:bg-muted",
                !conAbajo && "text-muted-foreground",
              )}
            >
              <span className={cn("size-3.5 shrink-0 rounded-[3px] border border-dashed border-muted-foreground", !conAbajo && "opacity-30")} aria-hidden />
              <span className={cn("flex-1 font-medium", !conAbajo && "line-through decoration-1")}>Pisos de abajo</span>
              <span className="dato text-xs text-muted-foreground">{abajo.length}</span>
              {conAbajo ? <Eye className="size-4 shrink-0 opacity-70" aria-hidden /> : <EyeOff className="size-4 shrink-0 opacity-70" aria-hidden />}
            </button>
          )}
          {hayTecho && (
            <button
              type="button"
              role="switch"
              aria-checked={conTecho}
              onClick={() => setConTecho((v) => !v)}
              className={cn(
                "flex min-h-11 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-sm transition-colors hover:bg-muted",
                !conTecho && "text-muted-foreground",
              )}
            >
              <House className={cn("size-3.5 shrink-0", !conTecho && "opacity-30")} aria-hidden />
              <span className={cn("flex-1 font-medium", !conTecho && "line-through decoration-1")}>Techo</span>
              {conTecho ? <Eye className="size-4 shrink-0 opacity-70" aria-hidden /> : <EyeOff className="size-4 shrink-0 opacity-70" aria-hidden />}
            </button>
          )}
          {conInstalaciones && !recinto && (
            <p className="px-2.5 pt-1 text-xs text-muted-foreground">Toca un recinto o una instalación para ver qué hay en él</p>
          )}
          {sinUbicar.length > 0 && (
            <p className="px-2.5 pt-1 text-xs text-muted-foreground">
              {sinUbicar.length === 1 ? "1 hallazgo sin ubicar" : `${sinUbicar.length} hallazgos sin ubicar`} en el plano
            </p>
          )}
        </div>
      </PanelFlotante>

      {/* Antes de la ficha, para que una ficha alta lo tape en vez de mezclarse con él. */}
      {(!plano.validado || aviso) && (
        <div className="absolute right-3 bottom-28 left-3 flex flex-col gap-1 sm:hidden">
          {/* En el celular el aviso también se ve: el jurado tiene que saber que es un plano de ejemplo. */}
          {aviso && <div className="self-start rounded-md border border-border bg-card/95 px-2 py-1 text-sm text-foreground">{aviso}</div>}
          {!plano.validado && <p className="rotulo text-muted-foreground">Propuesta · validar con profesional</p>}
        </div>
      )}

      <div className="absolute top-3 right-3 hidden max-w-56 flex-col items-end gap-1.5 text-right sm:flex">
        {!plano.validado && <p className="rotulo text-muted-foreground">Propuesta · validar con profesional</p>}
        {aviso && <div className="text-xs text-muted-foreground">{aviso}</div>}
      </div>

      {elegido ? (
        <PanelFlotante
          className="absolute right-3 bottom-3 left-3 max-h-[calc(100%-1.5rem)] overflow-y-auto p-3 sm:left-auto sm:w-80"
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
          {servicio && (
            <p className={cn("mt-2 flex items-center gap-1.5 text-sm", servicio.vencido ? "font-semibold text-destructive" : servicio.porVencer ? "font-semibold text-foreground" : "text-muted-foreground")}>
              <AlarmClock className="size-4 shrink-0" aria-hidden />
              {etiquetaServicio(servicio)}
            </p>
          )}
          {elegido.zona && <p className="mt-2 text-sm">{elegido.zona.nombre}</p>}
          {elegido.texto && <p className="mt-1 text-sm text-muted-foreground">“{elegido.texto}”</p>}
          {detalle?.(elegido)}
        </PanelFlotante>
      ) : recinto ? (
        <InstalacionesRecinto
          recinto={recinto}
          instalaciones={porRecinto.get(recinto.id) ?? []}
          visibles={{ electrica: capas.electrica, sanitaria: capas.sanitaria, clima: capas.clima, gas: capas.gas }}
          onCerrar={() => setRecintoElegido(null)}
          className="absolute right-3 bottom-3 left-3 max-h-[45%] overflow-y-auto sm:left-auto sm:max-h-[calc(100%-1.5rem)] sm:w-80"
        />
      ) : (
        <PanelFlotante className="absolute right-3 bottom-3 left-3 p-1.5 sm:left-auto">
          <div className="flex items-center justify-between gap-2 px-1.5 pb-1">
            <p className="rotulo text-muted-foreground">Semáforo · toca para filtrar</p>
            <Badge variant="contorno" className="dato">
              {nivelActual?.nombre}
            </Badge>
          </div>
          <div role="group" aria-label="Filtrar hallazgos por prioridad" className="grid grid-cols-3 gap-1">
            {ORDEN_PRIORIDAD.map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={filtro[p]}
                aria-label={`${PRIORIDAD[p].etiqueta}, ${PRIORIDAD[p].plazo}: ${cuentaColores[p]} en este piso${filtro[p] ? "" : ", oculto"}`}
                title={PRIORIDAD[p].descripcion}
                onClick={() => alternarColor(p)}
                className={cn(
                  "flex min-h-11 items-center justify-center gap-1.5 rounded-md border px-2 text-xs font-medium whitespace-nowrap transition-colors",
                  filtro[p] ? "border-border bg-card hover:bg-muted" : "border-dashed border-border bg-muted text-muted-foreground line-through",
                )}
              >
                <SemaforoIcono prioridad={p} className={cn("size-3.5", !filtro[p] && "opacity-40")} />
                {PRIORIDAD[p].plazo}
                <span className="dato rounded-sm bg-muted px-1">{cuentaColores[p]}</span>
              </button>
            ))}
          </div>
        </PanelFlotante>
      )}

    </div>
  );
}
