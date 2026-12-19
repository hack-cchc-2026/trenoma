"use client";

import type { CapaPlanoId, Plano, Punto } from "@trenoma/contracts";
import { Badge, Button, cn, Field, Input } from "@trenoma/ui";
import { capa as color, neutro } from "@trenoma/ui/tokens";
import { ArrowDown, ArrowUp, Check, Combine, Magnet, Maximize, Minus, MousePointer2, Plus, Save, Trash2, Undo2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as EventoPuntero } from "react";
import {
  agregarNivel,
  agregarRecinto,
  ajustar,
  borrar,
  buscar,
  cambiarCapa,
  cambiarRecinto,
  dibujar,
  HERRAMIENTAS,
  intercambiarNiveles,
  problemas,
  unirRecintos,
  type Herramienta,
} from "@/lib/plano/edicion";
import { formatoM2, nivelesOrdenados, ORDEN_CAPAS } from "@/lib/plano/geometria";

const NOMBRE_CAPA: Record<CapaPlanoId, string> = {
  arquitectura: "Arquitectura",
  estructura: "Estructura",
  electrica: "Eléctrica",
  sanitaria: "Sanitaria",
  clima: "Clima",
  gas: "Gas",
};
const ANCHO_LINEA: Record<CapaPlanoId, number> = { arquitectura: 0.05, estructura: 0.05, sanitaria: 0.07, electrica: 0.05, clima: 0.09, gas: 0.06 };
const GUIONES: Partial<Record<CapaPlanoId, string>> = { sanitaria: "0.25 0.15", electrica: "0.08 0.15", gas: "0.3 0.08 0.06 0.08" };

interface Vista {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface EditorPlanoProps {
  plano: Plano;
  /** Guarda el plano. Devuelve el guardado o un error para mostrar. */
  onGuardar: (plano: Plano) => Promise<{ plano: Plano } | { error: string }>;
  aviso?: string | null;
  className?: string;
}

/**
 * 3.23 · Editor del plano: dibujar recintos, muros, pilares, cañerías, canales eléctricos y ductos;
 * renombrar o borrar lo que haya; cambiar de capa lo que vino mal de un CAD; agregar pisos.
 * Con el dedo o el mouse: cada toque agrega un punto; «Terminar» (o Enter, o doble clic) cierra la figura.
 */
export function EditorPlano({ plano: inicial, onGuardar, aviso, className }: EditorPlanoProps) {
  const [plano, setPlano] = useState(inicial);
  const [historia, setHistoria] = useState<Plano[]>([]);
  const [nivel, setNivel] = useState(() => nivelesOrdenados(inicial)[0]!.numero);
  const [herramienta, setHerramienta] = useState<Herramienta | null>(null);
  const [puntos, setPuntos] = useState<Punto[]>([]);
  const [cursor, setCursor] = useState<Punto | null>(null);
  const [seleccion, setSeleccion] = useState<string | null>(null);
  /** Recinto al que se le va a unir el próximo que se toque. */
  const [uniendo, setUniendo] = useState<string | null>(null);
  useEffect(() => {
    if (!seleccion) setUniendo(null);
  }, [seleccion]);
  const [iman, setIman] = useState(true);
  const [estado, setEstado] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [sinGuardar, setSinGuardar] = useState(false);
  const svg = useRef<SVGSVGElement>(null);
  const arrastre = useRef<{ x: number; y: number; vista: Vista } | null>(null);

  const encuadre = useCallback((): Vista => {
    const m = Math.max(plano.ancho, plano.largo) * 0.08 + 1;
    return { x: -m, y: -m, w: plano.ancho + 2 * m, h: plano.largo + 2 * m };
  }, [plano.ancho, plano.largo]);
  const [vista, setVista] = useState<Vista>(encuadre);

  const cambiar = (nuevo: Plano | null, mensaje?: string) => {
    if (!nuevo) {
      if (mensaje) setEstado({ tipo: "error", texto: mensaje });
      return false;
    }
    setHistoria((h) => [...h.slice(-49), plano]);
    setPlano(nuevo);
    setSinGuardar(true);
    setEstado(null);
    return true;
  };

  const deshacer = () => {
    const previo = historia.at(-1);
    if (!previo) return;
    setHistoria((h) => h.slice(0, -1));
    setPlano(previo);
    setSeleccion(null);
    setSinGuardar(true);
  };

  const terminar = useCallback(() => {
    if (!herramienta) return;
    const h = HERRAMIENTAS[herramienta];
    if (puntos.length < h.minimo) {
      setEstado({ tipo: "error", texto: `${h.etiqueta}: faltan puntos (mínimo ${h.minimo}).` });
      return;
    }
    if (herramienta === "recinto") {
      const r = agregarRecinto(plano, nivel, puntos);
      if (r && cambiar(r.plano)) setSeleccion(r.recinto.id);
      else setEstado({ tipo: "error", texto: "El recinto es muy chico o le faltan puntos." });
    } else {
      cambiar(dibujar(plano, nivel, herramienta, puntos), "No se pudo dibujar: revisa los puntos.");
    }
    setPuntos([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [herramienta, puntos, plano, nivel]);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea, select")) return;
      if (e.key === "Escape") {
        setPuntos([]);
        setHerramienta(null);
        setUniendo(null);
      } else if (e.key === "Enter") terminar();
      else if ((e.key === "Delete" || e.key === "Backspace") && seleccion) {
        if (cambiar(borrar(plano, seleccion), "El plano necesita al menos un recinto.")) setSeleccion(null);
      } else if (e.key === "z" && (e.ctrlKey || e.metaKey)) deshacer();
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  });

  // Aviso al salir con cambios sin guardar.
  useEffect(() => {
    if (!sinGuardar) return;
    const antes = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", antes);
    return () => window.removeEventListener("beforeunload", antes);
  }, [sinGuardar]);

  const aMetros = (e: { clientX: number; clientY: number }): Punto | null => {
    const m = svg.current?.getScreenCTM();
    if (!m) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return ajustar({ x: p.x, y: p.y }, iman ? 0.1 : null);
  };

  const alBajar = (e: EventoPuntero<SVGSVGElement>) => {
    if (herramienta) {
      const p = aMetros(e);
      if (!p) return;
      if (herramienta === "pilar") {
        cambiar(dibujar(plano, nivel, "pilar", [p]));
        return;
      }
      // Tocar el primer punto de un recinto lo cierra.
      const primero = puntos[0];
      if (herramienta === "recinto" && primero && puntos.length >= 3 && Math.hypot(primero.x - p.x, primero.y - p.y) < vista.w / 60) {
        terminar();
        return;
      }
      setPuntos((ps) => [...ps, p]);
      return;
    }
    if (e.target === svg.current || (e.target as Element).getAttribute("data-fondo")) {
      setSeleccion(null);
      arrastre.current = { x: e.clientX, y: e.clientY, vista };
      svg.current?.setPointerCapture(e.pointerId);
    }
  };
  const alMover = (e: EventoPuntero<SVGSVGElement>) => {
    if (herramienta) setCursor(aMetros(e));
    const a = arrastre.current;
    const caja = svg.current?.getBoundingClientRect();
    if (!a || !caja) return;
    const k = a.vista.w / caja.width;
    setVista({ ...a.vista, x: a.vista.x - (e.clientX - a.x) * k, y: a.vista.y - (e.clientY - a.y) * k });
  };
  const alSoltar = () => {
    arrastre.current = null;
  };
  const zoom = (factor: number) =>
    setVista((v) => ({ x: v.x + (v.w * (1 - factor)) / 2, y: v.y + (v.h * (1 - factor)) / 2, w: v.w * factor, h: v.h * factor }));

  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const rueda = (e: WheelEvent) => {
      e.preventDefault();
      zoom(e.deltaY > 0 ? 1.15 : 1 / 1.15);
    };
    el.addEventListener("wheel", rueda, { passive: false });
    return () => el.removeEventListener("wheel", rueda);
  }, []);

  const elegirHerramienta = (h: Herramienta | null) => {
    setHerramienta(h);
    setPuntos([]);
    setSeleccion(null);
    setUniendo(null);
  };

  const guardar = async () => {
    const faltas = problemas(plano);
    if (faltas.length) {
      setEstado({ tipo: "error", texto: faltas.join(" ") });
      return;
    }
    setGuardando(true);
    const r = await onGuardar(plano).catch(() => ({ error: "No se pudo guardar. Revisa la señal y vuelve a intentar." }));
    setGuardando(false);
    if ("error" in r) {
      setEstado({ tipo: "error", texto: r.error });
      return;
    }
    setPlano(r.plano);
    setSinGuardar(false);
    setEstado({ tipo: "ok", texto: "Plano guardado. Queda como propuesta hasta que un profesional lo valide." });
  };

  const niveles = nivelesOrdenados(plano);
  const recintos = plano.recintos.filter((r) => r.nivel === nivel);
  const capas = useMemo(
    () => ORDEN_CAPAS.map((id) => ({ id, elementos: plano.capas.find((c) => c.id === id)?.elementos.filter((e) => e.nivel === nivel) ?? [] })),
    [plano.capas, nivel],
  );
  const elegido = seleccion ? buscar(plano, seleccion) : null;
  const tamTexto = Math.max(vista.w / 70, 0.12);
  const rejilla = vista.w > 120 ? 10 : 1;
  const enCurso = cursor && herramienta && herramienta !== "pilar" ? [...puntos, cursor] : puntos;

  return (
    <div className={cn("grid min-h-0 gap-3 lg:grid-cols-[minmax(0,1fr)_20rem]", className)}>
      <div className="flex min-h-0 flex-col gap-2">
        {/* Herramientas */}
        <div role="toolbar" aria-label="Herramientas de dibujo" className="flex flex-wrap items-center gap-1 rounded-lg border border-border bg-card p-1.5">
          <Button variant={herramienta === null ? "secondary" : "ghost"} size="sm" aria-pressed={herramienta === null} onClick={() => elegirHerramienta(null)}>
            <MousePointer2 aria-hidden /> Elegir
          </Button>
          {(Object.keys(HERRAMIENTAS) as Herramienta[]).map((h) => {
            const capa = HERRAMIENTAS[h].capa;
            return (
              <Button key={h} variant={herramienta === h ? "secondary" : "ghost"} size="sm" aria-pressed={herramienta === h} onClick={() => elegirHerramienta(h)}>
                <span aria-hidden className="inline-block size-3 rounded-sm border border-border-strong" style={{ background: capa ? color[capa] : color.recinto }} />
                {HERRAMIENTAS[h].etiqueta}
              </Button>
            );
          })}
          <span className="mx-1 h-6 w-px bg-border" aria-hidden />
          <Button variant={iman ? "secondary" : "ghost"} size="icon" aria-pressed={iman} onClick={() => setIman((i) => !i)} aria-label="Imán a 10 cm" title="Imán a 10 cm">
            <Magnet aria-hidden />
          </Button>
          <Button variant="ghost" size="icon" onClick={deshacer} disabled={!historia.length} aria-label="Deshacer">
            <Undo2 aria-hidden />
          </Button>
        </div>

        {herramienta && herramienta !== "pilar" && (
          <div role="status" className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-muted px-3 py-2 text-sm">
            <span className="flex-1">
              {HERRAMIENTAS[herramienta].etiqueta}: toca el plano para poner cada punto ({puntos.length} puesto{puntos.length === 1 ? "" : "s"}).
              {herramienta === "recinto" ? " Toca el primer punto o «Terminar» para cerrarlo." : " «Terminar» o Enter para cortar la línea."}
            </span>
            <Button size="sm" variant="secondary" onClick={terminar} disabled={puntos.length < HERRAMIENTAS[herramienta].minimo}>
              <Check aria-hidden /> Terminar
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setPuntos([])} disabled={!puntos.length}>
              <X aria-hidden /> Borrar puntos
            </Button>
          </div>
        )}
        {herramienta === "pilar" && (
          <p role="status" className="rounded-md border border-border bg-muted px-3 py-2 text-sm">
            Pilar: cada toque pone un pilar de 30 × 30 cm.
          </p>
        )}

        <div className="relative min-h-[420px] flex-1 overflow-hidden rounded-lg border border-border bg-card">
          <svg
            ref={svg}
            viewBox={`${vista.x} ${vista.y} ${vista.w} ${vista.h}`}
            preserveAspectRatio="xMidYMid meet"
            className={cn("absolute inset-0 size-full touch-none select-none", herramienta ? "cursor-crosshair" : "cursor-grab")}
            role="application"
            aria-label={`Editor del plano, ${niveles.find((n) => n.numero === nivel)?.nombre ?? ""}`}
            onPointerDown={alBajar}
            onPointerMove={alMover}
            onPointerUp={alSoltar}
            onPointerLeave={() => setCursor(null)}
            onDoubleClick={terminar}
          >
            <Rejilla vista={vista} paso={rejilla} />
            <rect data-fondo="1" x={0} y={0} width={plano.ancho} height={plano.largo} fill="none" stroke={neutro.bordeFuerte} strokeWidth={0.02} strokeDasharray="0.2 0.2" />
            {recintos.map((r) => (
              <g key={r.id}>
                <polygon
                  points={r.poligono.map((p) => `${p.x},${p.y}`).join(" ")}
                  fill={color.recinto}
                  stroke={seleccion === r.id ? neutro.tinta : neutro.tintaSuave}
                  strokeWidth={seleccion === r.id ? 0.08 : 0.03}
                  strokeDasharray={uniendo && r.id !== uniendo ? "0.15 0.1" : undefined}
                  className={herramienta ? undefined : "cursor-pointer"}
                  onPointerDown={(e) => {
                    if (herramienta) return;
                    e.stopPropagation();
                    if (uniendo) {
                      if (r.id !== uniendo && cambiar(unirRecintos(plano, uniendo, r.id), "Solo se unen recintos que se tocan o que separa un muro.")) setSeleccion(uniendo);
                      setUniendo(null);
                      return;
                    }
                    setSeleccion(r.id);
                  }}
                />
                <text x={centro(r.poligono).x} y={centro(r.poligono).y} fontSize={tamTexto} textAnchor="middle" fill={neutro.tinta} pointerEvents="none" fontFamily="var(--font-mono, monospace)">
                  {r.codigo}
                  <tspan x={centro(r.poligono).x} dy={tamTexto * 1.2} fontSize={tamTexto * 0.85} fill={neutro.tintaSuave}>
                    {r.nombre.split(" · ").at(-1)}
                  </tspan>
                </text>
              </g>
            ))}
            {capas.map(({ id, elementos }) => (
              <g key={id} data-capa={id}>
                {elementos.map((e) => {
                  const marcado = seleccion === e.id;
                  const comun = {
                    className: herramienta ? undefined : "cursor-pointer",
                    onPointerDown: (ev: EventoPuntero<SVGElement>) => {
                      if (herramienta) return;
                      ev.stopPropagation();
                      setSeleccion(e.id);
                    },
                  };
                  const pts = e.puntos.map((p) => `${p.x},${p.y}`).join(" ");
                  return e.forma === "poligono" ? (
                    <polygon key={e.id} points={pts} fill={color[id]} stroke={marcado ? neutro.tinta : "none"} strokeWidth={0.06} {...comun} />
                  ) : (
                    <polyline
                      key={e.id}
                      points={pts}
                      fill="none"
                      stroke={marcado ? neutro.tinta : color[id]}
                      strokeWidth={ANCHO_LINEA[id] * (marcado ? 2.2 : 1)}
                      strokeDasharray={GUIONES[id]}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      {...comun}
                    />
                  );
                })}
              </g>
            ))}
            {enCurso.length > 0 && herramienta && (
              <g pointerEvents="none">
                {herramienta === "recinto" && enCurso.length >= 3 ? (
                  <polygon points={enCurso.map((p) => `${p.x},${p.y}`).join(" ")} fill={neutro.hundido} fillOpacity={0.7} stroke={neutro.tinta} strokeWidth={0.04} strokeDasharray="0.15 0.1" />
                ) : (
                  <polyline
                    points={enCurso.map((p) => `${p.x},${p.y}`).join(" ")}
                    fill="none"
                    stroke={HERRAMIENTAS[herramienta].capa ? color[HERRAMIENTAS[herramienta].capa!] : neutro.tinta}
                    strokeWidth={herramienta === "muro" ? 0.15 : 0.06}
                    strokeDasharray="0.15 0.1"
                  />
                )}
                {puntos.map((p, i) => (
                  <circle key={i} cx={p.x} cy={p.y} r={tamTexto * 0.35} fill={neutro.papel} stroke={neutro.tinta} strokeWidth={0.03} />
                ))}
              </g>
            )}
            {cursor && herramienta && (
              <text x={cursor.x + tamTexto * 0.6} y={cursor.y - tamTexto * 0.6} fontSize={tamTexto * 0.8} fill={neutro.tintaSuave} pointerEvents="none" fontFamily="var(--font-mono, monospace)">
                {cursor.x.toFixed(1)} , {cursor.y.toFixed(1)} m
              </text>
            )}
          </svg>
          <div className="absolute right-2 bottom-2 flex flex-col gap-1">
            <Button variant="secondary" size="icon" onClick={() => zoom(1 / 1.3)} aria-label="Acercar">
              <Plus aria-hidden />
            </Button>
            <Button variant="secondary" size="icon" onClick={() => zoom(1.3)} aria-label="Alejar">
              <Minus aria-hidden />
            </Button>
            <Button variant="secondary" size="icon" onClick={() => setVista(encuadre())} aria-label="Ver todo el plano">
              <Maximize aria-hidden />
            </Button>
          </div>
        </div>
      </div>

      {/* Panel lateral: pisos, lo elegido y guardar */}
      <aside className="flex flex-col gap-3">
        {aviso && (
          <p role="status" className="rounded-md border border-border bg-muted px-3 py-2 text-sm">
            {aviso}
          </p>
        )}
        <section aria-labelledby="pisos" className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3">
          <h2 id="pisos" className="text-lg">
            Piso
          </h2>
          <div className="flex flex-wrap gap-1">
            {niveles.map((n) => (
              <Button key={n.numero} size="sm" variant={n.numero === nivel ? "secondary" : "ghost"} aria-pressed={n.numero === nivel} onClick={() => (setNivel(n.numero), setSeleccion(null), setPuntos([]))}>
                {n.nombre}
              </Button>
            ))}
          </div>
          <div className="flex gap-1">
            <Button size="sm" variant="ghost" onClick={() => { const r = agregarNivel(plano, "arriba"); if (cambiar(r.plano)) setNivel(r.nivel); }}>
              <Plus aria-hidden /> Piso arriba
            </Button>
            <Button size="sm" variant="ghost" onClick={() => { const r = agregarNivel(plano, "abajo"); if (cambiar(r.plano)) setNivel(r.nivel); }}>
              <Plus aria-hidden /> Subterráneo
            </Button>
          </div>
          {niveles.length > 1 && (
            <div className="flex flex-wrap gap-1">
              {(["arriba", "abajo"] as const).map((hacia) => {
                const i = niveles.findIndex((n) => n.numero === nivel);
                const otro = niveles[hacia === "arriba" ? i - 1 : i + 1]; // niveles va de arriba hacia abajo
                return (
                  <Button
                    key={hacia}
                    size="sm"
                    variant="ghost"
                    disabled={!otro}
                    title={otro ? `Cambia todo lo de este piso con lo de ${otro.nombre}` : undefined}
                    onClick={() => otro && cambiar(intercambiarNiveles(plano, nivel, otro.numero)) && (setNivel(otro.numero), setSeleccion(null))}
                  >
                    {hacia === "arriba" ? <ArrowUp aria-hidden /> : <ArrowDown aria-hidden />} {hacia === "arriba" ? "Subir este piso" : "Bajar este piso"}
                  </Button>
                );
              })}
            </div>
          )}
          <p className="text-sm text-muted-foreground">
            {recintos.length} recintos · {capas.reduce((n, c) => n + c.elementos.length, 0)} elementos en este piso
          </p>
        </section>

        <section aria-labelledby="elegido" className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3">
          <h2 id="elegido" className="text-lg">
            Lo elegido
          </h2>
          {!elegido ? (
            <p className="text-sm text-muted-foreground">Con «Elegir», toca un recinto, muro o instalación para cambiarlo o borrarlo. Arrastra el fondo para moverte.</p>
          ) : elegido.tipo === "recinto" ? (
            <FichaRecinto
              key={elegido.recinto.id}
              codigo={elegido.recinto.codigo}
              nombre={elegido.recinto.nombre}
              m2={elegido.recinto.m2}
              onCambiar={(c) => cambiar(cambiarRecinto(plano, elegido.recinto.id, c))}
            />
          ) : (
            <div className="flex flex-col gap-2">
              <p className="flex items-center gap-2">
                <Badge variant="contorno">{elegido.elemento.forma === "linea" ? "Línea" : "Sólido"}</Badge>
                <span className="dato text-sm text-muted-foreground">{elegido.elemento.puntos.length} puntos · a {elegido.elemento.base} m del piso</span>
              </p>
              <label className="flex flex-col gap-1 text-sm font-semibold">
                Capa
                <select
                  className="min-h-11 rounded-md border border-border bg-background px-3 text-base font-normal"
                  value={elegido.capa}
                  onChange={(e) => cambiar(cambiarCapa(plano, elegido.elemento.id, e.target.value as CapaPlanoId))}
                >
                  {ORDEN_CAPAS.map((c) => (
                    <option key={c} value={c}>
                      {NOMBRE_CAPA[c]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          {elegido?.tipo === "recinto" &&
            (uniendo === elegido.recinto.id ? (
              <div className="flex flex-col gap-2 rounded-md border border-dashed border-border p-2">
                <p className="text-sm">Toca el recinto vecino que quieres unir a {elegido.recinto.codigo}. Queda con este código y nombre, y el muro entre los dos pasa a ser parte del recinto.</p>
                <Button variant="ghost" size="sm" onClick={() => setUniendo(null)}>
                  <X aria-hidden /> Cancelar
                </Button>
              </div>
            ) : (
              <Button variant="secondary" onClick={() => setUniendo(elegido.recinto.id)}>
                <Combine aria-hidden /> Unir con otro recinto
              </Button>
            ))}
          {elegido && (
            <Button variant="secondary" onClick={() => cambiar(borrar(plano, seleccion!), "El plano necesita al menos un recinto.") && setSeleccion(null)}>
              <Trash2 aria-hidden /> Borrar
            </Button>
          )}
        </section>

        <div className="flex flex-col gap-2">
          <Button onClick={guardar} disabled={guardando || !sinGuardar}>
            <Save aria-hidden /> {guardando ? "Guardando…" : sinGuardar ? "Guardar plano" : "Sin cambios"}
          </Button>
          <p role="status" aria-live="polite" className={cn("text-sm", !estado && "sr-only", estado?.tipo === "error" ? "text-destructive" : "text-foreground")}>
            {estado?.texto ?? ""}
          </p>
        </div>
      </aside>
    </div>
  );
}

function FichaRecinto({ codigo, nombre, m2, onCambiar }: { codigo: string; nombre: string; m2: number; onCambiar: (c: { codigo: string; nombre: string }) => void }) {
  const [c, setC] = useState(codigo);
  const [n, setN] = useState(nombre);
  const cambiado = c.trim() !== codigo || n.trim() !== nombre;
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (cambiado) onCambiar({ codigo: c, nombre: n });
      }}
    >
      <p className="dato text-sm text-muted-foreground">{formatoM2(m2)}</p>
      <Field label="Código">{(p) => <Input {...p} value={c} onChange={(e) => setC(e.target.value)} maxLength={20} className="dato" />}</Field>
      <Field label="Nombre">{(p) => <Input {...p} value={n} onChange={(e) => setN(e.target.value)} maxLength={80} />}</Field>
      <Button type="submit" variant="secondary" disabled={!cambiado}>
        <Check aria-hidden /> Cambiar nombre
      </Button>
    </form>
  );
}

function Rejilla({ vista: v, paso }: { vista: Vista; paso: number }) {
  // El lienzo puede ser más ancho o alto que el viewBox (preserveAspectRatio meet): se cubre de sobra.
  const vista = { x: v.x - v.w, y: v.y - v.h, w: v.w * 3, h: v.h * 3 };
  const xs: number[] = [];
  const ys: number[] = [];
  for (let x = Math.ceil(vista.x / paso) * paso; x < vista.x + vista.w && xs.length < 1200; x += paso) xs.push(x);
  for (let y = Math.ceil(vista.y / paso) * paso; y < vista.y + vista.h && ys.length < 1200; y += paso) ys.push(y);
  const ancho = v.w / 900;
  return (
    <g data-fondo="1" pointerEvents="none" aria-hidden>
      {xs.map((x) => (
        <line key={`x${x}`} x1={x} x2={x} y1={vista.y} y2={vista.y + vista.h} stroke={color.cuadricula} strokeWidth={ancho} />
      ))}
      {ys.map((y) => (
        <line key={`y${y}`} y1={y} y2={y} x1={vista.x} x2={vista.x + vista.w} stroke={color.cuadricula} strokeWidth={ancho} />
      ))}
    </g>
  );
}

function centro(pol: Punto[]): Punto {
  return { x: pol.reduce((s, p) => s + p.x, 0) / pol.length, y: pol.reduce((s, p) => s + p.y, 0) / pol.length };
}
