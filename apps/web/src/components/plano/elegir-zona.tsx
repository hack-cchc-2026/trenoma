"use client";

import { ErrorApi, Plano, type ZonaMarcada } from "@trenoma/contracts";
import { Button, cn, Selector } from "@trenoma/ui";
import { Check, RotateCcw, X, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { etiquetaZona, RUTA_PLANO_CHAT, zonaDeRecinto } from "@/lib/chat/zona";
import { largoEscala, nivelInicial, nivelesOrdenados, recintosDelNivel } from "@/lib/plano/geometria";
import { PlanoSvg } from "./plano-svg.tsx";

const SIN_PLANO = "No se pudo traer el plano. Revisa la señal y vuelve a intentar.";
/** Solo lo que ayuda a ubicarse: sin instalaciones ni otros hallazgos. */
const CAPAS = { arquitectura: true, estructura: true, electrica: false, sanitaria: false, gas: false, clima: false, hallazgos: false };
const SIN_SEMAFORO = new Map<string, never>();
const nada = () => {};
/** Cuánto se puede acercar. En el celular, con 1 cabe todo el piso pero los nombres quedan chicos. */
const ACERCAR = [1, 1.75, 2.75];

async function traerPlano(obraId: string, signal: AbortSignal): Promise<Plano> {
  const res = await fetch(`${RUTA_PLANO_CHAT}?${new URLSearchParams({ obra: obraId })}`, { signal });
  const cuerpo: unknown = await res.json().catch(() => null);
  if (res.ok) return Plano.parse(cuerpo);
  const error = ErrorApi.safeParse(cuerpo);
  throw new Error(error.success ? error.data.error.mensaje : SIN_PLANO);
}

interface MapaZonaProps {
  obraId: string;
  valor: ZonaMarcada | null;
  onElegir: (zona: ZonaMarcada | null) => void;
  className?: string;
}

/** 3.31 · El plano por pisos para tocar un recinto. También se puede elegir de una lista, sin usar el dibujo. */
export function MapaZona({ obraId, valor, onElegir, className }: MapaZonaProps) {
  const [plano, setPlano] = useState<Plano | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [intento, setIntento] = useState(0);
  const [nivel, setNivel] = useState(0);
  const [zoom, setZoom] = useState(0);
  const lienzo = useRef<HTMLDivElement>(null);

  // Al acercar, queda al centro el recinto elegido, o el medio del piso.
  useLayoutEffect(() => {
    const caja = lienzo.current;
    if (!caja) return;
    const vista = caja.getBoundingClientRect();
    const elegido = [...caja.querySelectorAll("polygon[data-recinto]")].find((p) => p.getAttribute("data-recinto") === valor?.codigo)?.getBoundingClientRect();
    const x = elegido ? elegido.left + elegido.width / 2 - vista.left + caja.scrollLeft : caja.scrollWidth / 2;
    const y = elegido ? elegido.top + elegido.height / 2 - vista.top + caja.scrollTop : caja.scrollHeight / 2;
    caja.scrollTo(x - caja.clientWidth / 2, y - caja.clientHeight / 2);
    // Elegir otro recinto no mueve el plano.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom, nivel]);

  useEffect(() => {
    const corte = new AbortController();
    setPlano(null);
    setError(null);
    traerPlano(obraId, corte.signal).then(
      (p) => {
        setNivel(p.niveles.some((n) => n.numero === valor?.nivel) ? valor!.nivel : nivelInicial(p));
        setPlano(p);
      },
      (e: unknown) => {
        if (corte.signal.aborted) return;
        // Sin red, o con un plano que no cumple el contrato, el detalle no le sirve a la persona.
        setError(e instanceof Error && e.constructor === Error ? e.message : SIN_PLANO);
      },
    );
    return () => corte.abort();
    // El valor solo decide el piso con que abre.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [obraId, intento]);

  const niveles = useMemo(() => (plano ? nivelesOrdenados(plano) : []), [plano]);

  if (error) {
    return (
      <div role="alert" className={cn("flex flex-col items-start gap-3 p-4", className)}>
        <p>{error} También puedes escribir el lugar en el mensaje.</p>
        <Button variant="secondary" onClick={() => setIntento((n) => n + 1)}>
          <RotateCcw aria-hidden /> Reintentar
        </Button>
      </div>
    );
  }
  if (!plano) {
    return (
      <p role="status" className={cn("flex items-center justify-center p-4 text-muted-foreground", className)}>
        Cargando el plano…
      </p>
    );
  }

  const elegir = (id: string | null) => {
    const r = plano.recintos.find((x) => x.id === id);
    if (r) setNivel(r.nivel);
    onElegir(r ? zonaDeRecinto(r) : null);
  };
  return (
    <div className={cn("flex min-h-0 flex-col gap-2", className)}>
      <div className="flex shrink-0 items-center gap-2">
        {niveles.length > 1 && (
          <div role="group" aria-label="Piso del plano" className="flex min-w-0 gap-1 overflow-x-auto">
            {niveles.map((n) => (
              <button
                key={n.numero}
                type="button"
                aria-pressed={n.numero === nivel}
                onClick={() => setNivel(n.numero)}
                className={cn(
                  "min-h-11 shrink-0 rounded-md border px-3 font-medium transition-colors",
                  n.numero === nivel ? "border-foreground bg-foreground text-background" : "border-border bg-card hover:bg-muted",
                )}
              >
                {n.nombre}
              </button>
            ))}
          </div>
        )}
        <div className="ml-auto flex shrink-0 gap-1">
          <Button variant="secondary" size="icon" aria-label="Alejar el plano" disabled={zoom === 0} onClick={() => setZoom((z) => z - 1)}>
            <ZoomOut aria-hidden />
          </Button>
          <Button variant="secondary" size="icon" aria-label="Acercar el plano" disabled={zoom === ACERCAR.length - 1} onClick={() => setZoom((z) => z + 1)}>
            <ZoomIn aria-hidden />
          </Button>
        </div>
      </div>
      <div className="relative min-h-0 flex-1">
        <div ref={lienzo} className="fondo-plano absolute inset-0 overflow-auto overscroll-contain rounded-md border border-border">
          <div className="relative" style={{ width: `${ACERCAR[zoom]! * 100}%`, height: `${ACERCAR[zoom]! * 100}%` }}>
            <PlanoSvg
              plano={plano}
              nivel={nivel}
              capas={CAPAS}
              conAbajo={false}
              marcadores={[]}
              semaforoZonas={SIN_SEMAFORO}
              seleccionado={null}
              onSeleccionar={nada}
              escala={largoEscala(plano.ancho)}
              recintoElegido={valor?.recinto_id ?? null}
              onElegirRecinto={elegir}
              className="absolute inset-0 h-full w-full"
            />
          </div>
        </div>
      </div>
      <Selector
        aria-label="Elegir el recinto de una lista"
        value={valor?.recinto_id ?? ""}
        onChange={elegir}
        placeholder="O elige de la lista"
        opciones={niveles.flatMap((n) => recintosDelNivel(plano, n.numero).map((r) => ({ value: r.id, label: etiquetaZona(r), grupo: n.nombre })))}
        className="shrink-0"
      />
    </div>
  );
}

interface VentanaZonaProps {
  obraId: string;
  valor: ZonaMarcada | null;
  onUsar: (zona: ZonaMarcada) => void;
  onCerrar: () => void;
}

/** El mapa en una ventana: pantalla completa en el celular, al centro en el computador. Se monta al abrir. */
export function VentanaZona({ obraId, valor, onUsar, onCerrar }: VentanaZonaProps) {
  const [zona, setZona] = useState(valor);
  const ventana = useRef<HTMLDialogElement>(null);
  const titulo = useId();

  useEffect(() => {
    const d = ventana.current;
    d?.showModal();
    return () => d?.close();
  }, []);

  return (
    <dialog
      ref={ventana}
      aria-labelledby={titulo}
      onCancel={(e) => {
        e.preventDefault();
        onCerrar();
      }}
      // Escape cierra el mapa, no la burbuja del chat que está detrás.
      onKeyDown={(e) => e.key === "Escape" && e.stopPropagation()}
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-background p-0 text-foreground backdrop:bg-foreground/40 sm:m-auto sm:h-[min(46rem,90dvh)] sm:w-[min(56rem,92vw)] sm:rounded-lg sm:border sm:border-border-strong"
    >
      <div className="flex h-full flex-col gap-3 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <h2 id={titulo} className="text-2xl">
              ¿Dónde es?
            </h2>
            <p className="text-muted-foreground">Toca el recinto en el plano.</p>
          </div>
          <Button variant="ghost" size="icon" onClick={onCerrar} aria-label="Cerrar el plano">
            <X aria-hidden />
          </Button>
        </div>
        <MapaZona obraId={obraId} valor={zona} onElegir={setZona} className="flex-1" />
        <div className="flex flex-col gap-2 sm:flex-row-reverse sm:items-center">
          <Button size="terreno" className="sm:w-auto" disabled={!zona} onClick={() => zona && onUsar(zona)}>
            <Check aria-hidden /> Usar esta zona
          </Button>
          <p aria-live="polite" className="order-first min-h-6 sm:order-none sm:flex-1">
            {zona ? <span className="dato font-semibold">{etiquetaZona(zona)}</span> : <span className="text-muted-foreground">Todavía no eliges un recinto.</span>}
          </p>
        </div>
      </div>
    </dialog>
  );
}

interface PedidoZonaProps {
  obraId: string;
  deshabilitado?: boolean;
  onUsar: (zona: ZonaMarcada) => void;
  onNoSe: () => void;
}

/** El mapa dentro del chat, cuando el agente está armando el reporte y le falta el lugar. */
export function PedidoZona({ obraId, deshabilitado, onUsar, onNoSe }: PedidoZonaProps) {
  const [zona, setZona] = useState<ZonaMarcada | null>(null);
  return (
    <section aria-label="Marcar el lugar en el plano" className="flex flex-col gap-3 rounded-lg border border-border-strong bg-card p-3">
      <MapaZona obraId={obraId} valor={zona} onElegir={setZona} className="h-96" />
      <p aria-live="polite" className="min-h-6">
        {zona ? <span className="dato font-semibold">{etiquetaZona(zona)}</span> : <span className="text-muted-foreground">Toca el recinto donde está el problema.</span>}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="lg" className="flex-1" disabled={deshabilitado || !zona} onClick={() => zona && onUsar(zona)}>
          <Check aria-hidden /> Usar esta zona
        </Button>
        <Button variant="ghost" size="lg" disabled={deshabilitado} onClick={onNoSe}>
          No sé el lugar
        </Button>
      </div>
    </section>
  );
}
