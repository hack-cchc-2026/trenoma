"use client";

import type { CapaCad, DibujoCad } from "@trenoma/contracts";
import { Button, cn, PanelFlotante } from "@trenoma/ui";
import { neutro } from "@trenoma/ui/tokens";
import { Eye, EyeOff, Layers, Maximize, Minus, Plus } from "lucide-react";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { largoEscalaCad, trazosADibujo } from "@/lib/cad/dibujo";

interface Vista {
  x: number;
  y: number;
  w: number;
  h: number;
}

const ZOOM_MIN = 1 / 400;

/** Una capa del archivo en el lienzo: un solo `path` para todos sus trazos y sus textos. */
const CapaSvg = memo(function CapaSvg({ capa }: { capa: CapaCad }) {
  const d = useMemo(() => trazosADibujo(capa.trazos), [capa.trazos]);
  return (
    <g data-capa={capa.nombre}>
      {d && <path d={d} fill="none" stroke={neutro.tinta} strokeWidth={1} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />}
      {capa.textos.map((t, i) => (
        <text
          key={i}
          x={t.x}
          y={t.y}
          fontSize={t.alto}
          fill={neutro.tinta}
          transform={t.angulo ? `rotate(${t.angulo} ${t.x} ${t.y})` : undefined}
          style={{ fontFamily: "var(--font-sans, sans-serif)" }}
        >
          {t.texto}
        </text>
      ))}
    </g>
  );
});

/** Interruptor de una capa del archivo, con el mismo aspecto que `CapaToggle` del sistema de diseño. */
function CapaCadToggle({ capa, activa, onChange }: { capa: CapaCad; activa: boolean; onChange: (activa: boolean) => void }) {
  const Icono = activa ? Eye : EyeOff;
  const cantidad = capa.trazos.length + capa.textos.length;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={activa}
      onClick={() => onChange(!activa)}
      className={cn(
        "flex min-h-11 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-sm transition-colors hover:bg-muted",
        !activa && "text-muted-foreground",
      )}
    >
      <span className={cn("size-3.5 shrink-0 rounded-[3px] bg-foreground", !activa && "opacity-30")} aria-hidden />
      <span className={cn("min-w-0 flex-1 truncate font-medium", !activa && "line-through decoration-1")} title={capa.nombre}>
        {capa.nombre}
      </span>
      <span className="dato text-xs text-muted-foreground">{cantidad}</span>
      <Icono className="size-4 shrink-0 opacity-70" aria-hidden />
    </button>
  );
}

/**
 * Visor 2D de un plano CAD subido (.dwg o .dxf): capas que se prenden y apagan, arrastrar para mover,
 * rueda o pellizco para acercar. Es una capa de fondo: no se cruza con los recintos ni los hallazgos.
 */
export function VisorCad({ dibujo, className }: { dibujo: DibujoCad; className?: string }) {
  const inicial = useMemo<Vista>(() => {
    const m = Math.max(dibujo.ancho, dibujo.largo, 1e-6) * 0.04;
    return { x: -m, y: -m, w: dibujo.ancho + 2 * m, h: dibujo.largo + 2 * m };
  }, [dibujo.ancho, dibujo.largo]);
  const [vista, setVista] = useState<Vista>(inicial);
  const [visibles, setVisibles] = useState(() => new Set(dibujo.capas.filter((c) => c.visible).map((c) => c.nombre)));
  const [panelAbierto, setPanelAbierto] = useState(false);
  const [lienzo, setLienzo] = useState({ w: 0, h: 0 });
  const svg = useRef<SVGSVGElement>(null);
  const punteros = useRef(new Map<number, { x: number; y: number }>());

  // Ancho real del lienzo, para la barra de escala.
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const obs = new ResizeObserver(() => setLienzo({ w: el.clientWidth, h: el.clientHeight }));
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  /** Punto de la pantalla en coordenadas del dibujo. */
  const aDibujo = useCallback((cx: number, cy: number) => {
    const el = svg.current;
    const ctm = el?.getScreenCTM();
    if (!el || !ctm) return null;
    const p = new DOMPoint(cx, cy).matrixTransform(ctm.inverse());
    return { x: p.x, y: p.y };
  }, []);

  const zoom = useCallback(
    (factor: number, centro?: { x: number; y: number } | null) => {
      setVista((v) => {
        const w = Math.min(inicial.w * 4, Math.max(inicial.w * ZOOM_MIN, v.w * factor));
        const f = w / v.w;
        const c = centro ?? { x: v.x + v.w / 2, y: v.y + v.h / 2 };
        return { x: c.x - (c.x - v.x) * f, y: c.y - (c.y - v.y) * f, w, h: v.h * f };
      });
    },
    [inicial.w],
  );

  // La rueda acerca y aleja donde está el mouse. `passive: false` para que no se mueva la página.
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const rueda = (e: WheelEvent) => {
      e.preventDefault();
      zoom(Math.exp(e.deltaY * 0.0015), aDibujo(e.clientX, e.clientY));
    };
    el.addEventListener("wheel", rueda, { passive: false });
    return () => el.removeEventListener("wheel", rueda);
  }, [zoom, aDibujo]);

  const bajar = (e: ReactPointerEvent<SVGSVGElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    punteros.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const mover = (e: ReactPointerEvent<SVGSVGElement>) => {
    const antes = punteros.current.get(e.pointerId);
    if (!antes) return;
    const ahora = { x: e.clientX, y: e.clientY };
    const otros = [...punteros.current].filter(([id]) => id !== e.pointerId).map(([, p]) => p);
    if (otros.length === 0) {
      const a = aDibujo(antes.x, antes.y);
      const b = aDibujo(ahora.x, ahora.y);
      if (a && b) setVista((v) => ({ ...v, x: v.x - (b.x - a.x), y: v.y - (b.y - a.y) }));
    } else {
      // Pellizco: la distancia entre los dos dedos cambia el zoom, alrededor del punto medio.
      const otro = otros[0]!;
      const d0 = Math.hypot(antes.x - otro.x, antes.y - otro.y);
      const d1 = Math.hypot(ahora.x - otro.x, ahora.y - otro.y);
      if (d0 > 0 && d1 > 0) zoom(d0 / d1, aDibujo((ahora.x + otro.x) / 2, (ahora.y + otro.y) / 2));
    }
    punteros.current.set(e.pointerId, ahora);
  };
  const soltar = (e: ReactPointerEvent<SVGSVGElement>) => {
    punteros.current.delete(e.pointerId);
  };

  const cambiar = (nombre: string, activa: boolean) =>
    setVisibles((s) => {
      const n = new Set(s);
      if (activa) n.add(nombre);
      else n.delete(nombre);
      return n;
    });

  // Con "meet", un metro mide en pantalla lo que dé el lado más justo del viewBox.
  const escala = dibujo.en_metros && lienzo.w > 0 ? largoEscalaCad(Math.min(lienzo.w / vista.w, lienzo.h / vista.h)) : null;
  const encendidas = dibujo.capas.filter((c) => visibles.has(c.nombre)).length;

  return (
    <div className={cn("fondo-plano relative h-full min-h-[480px] overflow-hidden rounded-lg border border-border", className)}>
      <svg
        ref={svg}
        role="img"
        aria-label={`Plano CAD ${dibujo.nombre}, ${encendidas} de ${dibujo.capas.length} capas encendidas`}
        viewBox={`${vista.x} ${vista.y} ${vista.w} ${vista.h}`}
        preserveAspectRatio="xMidYMid meet"
        className="absolute inset-0 size-full cursor-grab touch-none select-none active:cursor-grabbing"
        onPointerDown={bajar}
        onPointerMove={mover}
        onPointerUp={soltar}
        onPointerCancel={soltar}
      >
        {dibujo.capas.map((c) => (visibles.has(c.nombre) ? <CapaSvg key={c.nombre} capa={c} /> : null))}
      </svg>

      <PanelFlotante className="absolute top-2 left-2 flex max-h-[calc(100%-1rem)] w-[min(18rem,calc(100%-1rem))] flex-col p-1.5">
        <button
          type="button"
          aria-expanded={panelAbierto}
          onClick={() => setPanelAbierto((a) => !a)}
          className="flex min-h-11 items-center gap-2 rounded-md px-2.5 text-sm font-semibold hover:bg-muted"
        >
          <Layers className="size-4" aria-hidden />
          <span className="flex-1 text-left">Capas</span>
          <span className="dato text-xs text-muted-foreground">
            {encendidas}/{dibujo.capas.length}
          </span>
        </button>
        {panelAbierto && (
          <>
            <div className="flex gap-1 px-1 pb-1">
              <Button size="sm" variant="ghost" className="flex-1" onClick={() => setVisibles(new Set(dibujo.capas.map((c) => c.nombre)))}>
                Prender todas
              </Button>
              <Button size="sm" variant="ghost" className="flex-1" onClick={() => setVisibles(new Set())}>
                Apagar todas
              </Button>
            </div>
            <div className="min-h-0 overflow-y-auto border-t border-border pt-1">
              {dibujo.capas.map((c) => (
                <CapaCadToggle key={c.nombre} capa={c} activa={visibles.has(c.nombre)} onChange={(a) => cambiar(c.nombre, a)} />
              ))}
            </div>
          </>
        )}
      </PanelFlotante>

      <div className="absolute top-2 right-2 flex flex-col gap-1">
        <Button size="icon" variant="secondary" aria-label="Acercar" onClick={() => zoom(1 / 1.5)}>
          <Plus aria-hidden />
        </Button>
        <Button size="icon" variant="secondary" aria-label="Alejar" onClick={() => zoom(1.5)}>
          <Minus aria-hidden />
        </Button>
        <Button size="icon" variant="secondary" aria-label="Ver el plano completo" onClick={() => setVista(inicial)}>
          <Maximize aria-hidden />
        </Button>
      </div>

      <div className="pointer-events-none absolute right-2 bottom-2 left-2 flex flex-wrap items-end justify-between gap-2">
        <span className="rotulo rounded-sm bg-card/90 px-1.5 py-0.5 text-muted-foreground">Capa de fondo · no se cruza con recintos ni hallazgos</span>
        {escala ? (
          <span className="flex items-center gap-2 rounded-sm bg-card/90 px-1.5 py-1" aria-label={`Escala: ${escala.texto}`}>
            <span className="block h-1 bg-foreground" style={{ width: escala.px }} aria-hidden />
            <span className="dato text-xs">{escala.texto}</span>
          </span>
        ) : (
          !dibujo.en_metros && <span className="dato rounded-sm bg-card/90 px-1.5 py-0.5 text-xs text-muted-foreground">Sin escala: el archivo no dice sus unidades</span>
        )}
      </div>
    </div>
  );
}
