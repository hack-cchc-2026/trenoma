"use client";

import type { CapaPlanoId, ElementoPlano, Plano, Prioridad } from "@trenoma/contracts";
import { PRIORIDAD } from "@trenoma/ui";
import { capa as color, neutro, plano as azul, semaforo } from "@trenoma/ui/tokens";
import { useState, type KeyboardEvent } from "react";
import {
  areaDibujo,
  cajaDe,
  centroide,
  elementosDelNivel,
  formatoM2,
  nivelesDeAbajo,
  ORDEN_CAPAS,
  puntosSvg,
  recintosDelNivel,
  type Marco,
  type MarcadorHallazgo,
} from "../../lib/plano/geometria.ts";
import { esEquipo, etiquetaInstalacion } from "../../lib/plano/instalaciones.ts";

/** Unidades de SVG por metro. Con esto los textos y trazos quedan en "px" de plano. */
export const ESCALA = 50;
const MARGEN = 24;
/** Espacio extra abajo para la barra de escala. */
const PIE = 30;
const MONO = "'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, monospace";

/** Cómo se dibuja cada capa (DISENO.md §4). */
const ESTILO_LINEA: Record<CapaPlanoId, { ancho: number; guiones?: string }> = {
  arquitectura: { ancho: 2 },
  estructura: { ancho: 2.5 },
  sanitaria: { ancho: 2.5, guiones: "6 4" },
  electrica: { ancho: 2, guiones: "2 4" },
  clima: { ancho: 2.5 },
  gas: { ancho: 2.5, guiones: "10 3 2 3" },
};
/** Muros llenos; instalaciones (shafts, ductos) con relleno suave y borde. */
const RELLENO: Record<CapaPlanoId, number> = { arquitectura: 0.9, estructura: 1, sanitaria: 0.22, electrica: 0.22, clima: 0.22, gas: 0.22 };

export interface PlanoSvgProps {
  plano: Plano;
  nivel: number;
  capas: Record<CapaPlanoId | "hallazgos", boolean>;
  /** Dibujar el piso de abajo punteado, de referencia. */
  conAbajo?: boolean;
  marcadores: MarcadorHallazgo[];
  /** Semáforo por zona: recinto_id → prioridad más urgente. */
  semaforoZonas: Map<string, Prioridad>;
  seleccionado: string | null;
  onSeleccionar: (id: string | null) => void;
  /** Largo de la barra de escala, en metros. */
  escala: number;
  /** Área en metros que se dibuja (el plano va al centro). Con el mismo marco, todos los planos tienen la misma escala. */
  marco?: Marco;
  /** 3.25 · Recinto elegido: se marca y sus instalaciones se ven más fuertes que las del resto. */
  recintoElegido?: string | null;
  /** 3.25 · Tocar un recinto lo elige (o lo suelta si ya estaba elegido). */
  onElegirRecinto?: (id: string | null) => void;
  /** 3.25 · Recintos donde está cada instalación del piso (ver `ubicacionesDelNivel`). */
  ubicaciones?: Map<string, string[]>;
  className?: string;
}

/** Lienzo 2D de un nivel. No guarda estado de capas ni de piso: lo recibe del visor. */
/** "D-204 · Baño" → "Baño": el código ya va en su propia línea. */
const nombreCorto = (nombre: string) => nombre.split(" · ").at(-1) ?? nombre;

export function PlanoSvg({
  plano,
  nivel,
  capas,
  conAbajo = true,
  marcadores,
  semaforoZonas,
  seleccionado,
  onSeleccionar,
  escala,
  marco,
  recintoElegido = null,
  onElegirRecinto,
  ubicaciones,
  className,
}: PlanoSvgProps) {
  const [enfocado, setEnfocado] = useState<string | null>(null);
  const ancho = plano.ancho * ESCALA;
  const largo = plano.largo * ESCALA;
  // Mismos metros por pixel en todos los pisos (el plano es uno solo) y, con `marco`, en todos los planos.
  const area = areaDibujo(plano, marco);
  const recintos = recintosDelNivel(plano, nivel);
  const conSemaforo = capas.hallazgos ? semaforoZonas : new Map<string, Prioridad>();
  const zonas = recintos.map((r) => {
    const p = conSemaforo.get(r.id);
    const c = centroide(r.poligono);
    const caja = cajaDe(r.poligono);
    const anchoPx = caja.ancho * ESCALA;
    const altoPx = caja.alto * ESCALA;
    const fuente = anchoPx >= r.codigo.length * 6.8 + 10 ? 11 : 9;
    const cabeCodigo = anchoPx >= r.codigo.length * fuente * 0.62 + 6 && altoPx >= 16;
    const nombre = nombreCorto(r.nombre);
    const cabeNombre = cabeCodigo && altoPx >= 42 && anchoPx >= nombre.length * 6.4 + 8;
    const cabeM2 = cabeCodigo && altoPx >= (cabeNombre ? 58 : 42);
    // Si un marcador cae sobre el rótulo, el rótulo se corre hacia el lado contrario al marcador.
    const tapa = capas.hallazgos
      ? marcadores.find((m) => m.recinto.id === r.id && Math.hypot(m.punto.x - c.x, m.punto.y - c.y) * ESCALA < (cabeNombre ? 40 : 28))
      : undefined;
    const salto = cabeNombre ? 40 : 30;
    const dy = !tapa ? 0 : tapa.punto.y >= c.y ? -Math.min(salto, altoPx / 2 - 14) : Math.min(salto, altoPx / 2 - 14);
    return { r, p, c, fuente, cabeCodigo, nombre, cabeNombre, cabeM2, dy };
  });
  const pisoAbajo = conAbajo ? nivelesDeAbajo(plano, nivel)[0] : undefined;
  const fantasmas = pisoAbajo
    ? recintosDelNivel(plano, pisoAbajo.numero).map((r) => ({ r, c: centroide(r.poligono), nombre: nombreCorto(r.nombre) }))
    : [];
  const nombreNivel = plano.niveles.find((n) => n.numero === nivel)?.nombre ?? `Nivel ${nivel}`;

  return (
    <svg
      viewBox={`${-MARGEN - area.dx * ESCALA} ${-MARGEN - area.dy * ESCALA} ${area.ancho * ESCALA + 2 * MARGEN} ${area.largo * ESCALA + 2 * MARGEN + PIE}`}
      className={className}
      role="img"
      aria-label={`Plano de ${nombreNivel}: ${recintos.length} recintos, ${marcadores.length} hallazgos abiertos`}
      onClick={() => {
        onSeleccionar(null);
        onElegirRecinto?.(null);
      }}
    >
      <g data-capa="recintos">
        {zonas.map(({ r, p }) => (
          <polygon
            key={r.id}
            data-recinto={r.codigo}
            points={puntosSvg(r.poligono, ESCALA)}
            fill={p ? semaforo[p].suave : color.recinto}
            stroke={p ? semaforo[p].fill : neutro.tinta}
            strokeWidth={p ? 2 : 1}
            strokeOpacity={p ? 1 : 0.45}
            className={onElegirRecinto ? "cursor-pointer" : undefined}
            onClick={
              onElegirRecinto
                ? (ev) => {
                    ev.stopPropagation();
                    onSeleccionar(null);
                    onElegirRecinto(recintoElegido === r.id ? null : r.id);
                  }
                : undefined
            }
          >
            <title>{`${r.nombre} · ${formatoM2(r.m2)}${p ? ` · ${PRIORIDAD[p].etiqueta} · ${PRIORIDAD[p].plazo}` : ""}`}</title>
          </polygon>
        ))}
      </g>

      {pisoAbajo && (
        <g data-capa="piso-abajo" pointerEvents="none" aria-hidden>
          {fantasmas.map(({ r }) => (
            <polygon
              key={r.id}
              points={puntosSvg(r.poligono, ESCALA)}
              fill="none"
              stroke={neutro.tintaSuave}
              strokeWidth={1.25}
              strokeDasharray="6 4"
              strokeOpacity={0.75}
            />
          ))}
          <g fontSize={11} textAnchor="middle" fill={neutro.tintaSuave} fillOpacity={0.9} style={{ fontFamily: "var(--font-sans)" }}>
            {fantasmas.map(({ r, c, nombre }) => (
              <text key={r.id} x={c.x * ESCALA} y={c.y * ESCALA + 22}>
                {`${nombre} ↓`}
              </text>
            ))}
          </g>
        </g>
      )}

      {ORDEN_CAPAS.map((id) =>
        capas[id] ? (
          <g key={id} data-capa={id}>
            {elementosDelNivel(plano, id, nivel).map((e) => {
              const donde = ubicaciones?.get(e.id);
              return (
                <Elemento
                  key={e.id}
                  capa={id}
                  elemento={e}
                  tenue={!!recintoElegido && !!ubicaciones?.has(e.id) && !donde?.includes(recintoElegido)}
                  titulo={ubicaciones?.has(e.id) ? etiquetaInstalacion(plano, id, e, donde) : null}
                  onTocar={
                    onElegirRecinto && donde?.length
                      ? () => {
                          onSeleccionar(null);
                          // Tocar una instalación elige su recinto (si ya está elegido, el siguiente que recorre).
                          const i = donde.indexOf(recintoElegido ?? "");
                          onElegirRecinto(donde[(i + 1) % donde.length]!);
                        }
                      : undefined
                  }
                />
              );
            })}
          </g>
        ) : null,
      )}

      {recintoElegido && (
        <g data-capa="recinto-elegido" pointerEvents="none" aria-hidden>
          {recintos
            .filter((r) => r.id === recintoElegido)
            .map((r) => (
              <polygon key={r.id} points={puntosSvg(r.poligono, ESCALA)} fill="none" stroke={azul.azul} strokeWidth={3.5} strokeLinejoin="round" />
            ))}
        </g>
      )}

      {/* Rótulos encima de las capas, con halo para leerse sobre cañerías y cables. */}
      <g data-capa="rotulos" pointerEvents="none" fontFamily={MONO} textAnchor="middle">
        {zonas.map(({ r, p, c, fuente, cabeCodigo, nombre, cabeNombre, cabeM2, dy }) => {
          const tinta = p ? semaforo[p].tinta : neutro.tinta;
          const halo = { stroke: p ? semaforo[p].suave : color.recinto, strokeWidth: 3.5, paintOrder: "stroke" as const, strokeLinejoin: "round" as const };
          return (
            <g key={r.id} fill={tinta}>
              {cabeCodigo && (
                <text x={c.x * ESCALA} y={c.y * ESCALA + dy + (cabeNombre ? (cabeM2 ? -10 : -3) : cabeM2 ? -3 : 4)} fontSize={fuente} fontWeight={600} {...halo}>
                  {r.codigo}
                </text>
              )}
              {cabeNombre && (
                <text x={c.x * ESCALA} y={c.y * ESCALA + dy + (cabeM2 ? 4 : 11)} fontSize={11} fontWeight={500} style={{ fontFamily: "var(--font-sans)" }} {...halo}>
                  {nombre}
                </text>
              )}
              {cabeM2 && (
                <text x={c.x * ESCALA} y={c.y * ESCALA + dy + (cabeNombre ? 18 : 11)} fontSize={10} {...halo}>
                  {formatoM2(r.m2)}
                </text>
              )}
            </g>
          );
        })}
      </g>

      <g data-escala aria-hidden transform={`translate(0 ${largo + 22})`} fill={neutro.tinta} stroke={neutro.tinta}>
        <rect width={escala * ESCALA} height={4} strokeWidth={0} />
        <path d={`M0 -4 V8 M${escala * ESCALA} -4 V8`} strokeWidth={1.5} fill="none" />
        <text x={escala * ESCALA + 8} y={7} fontFamily={MONO} fontSize={11} stroke="none">
          {`${escala.toLocaleString("es-CL")} m`}
        </text>
        {pisoAbajo && (
          <g transform={`translate(${escala * ESCALA + 64} 0)`} stroke={neutro.tintaSuave}>
            <path d="M0 2 H24" strokeWidth={1.25} strokeDasharray="6 4" fill="none" />
            <text x={30} y={7} fontFamily={MONO} fontSize={11} stroke="none" fill={neutro.tintaSuave}>
              {`${pisoAbajo.nombre} (abajo)`}
            </text>
          </g>
        )}
      </g>

      {capas.hallazgos && (
        <g data-capa="hallazgos">
          {marcadores.map(({ hallazgo: h, punto }) => {
            const resaltado = seleccionado === h.id || enfocado === h.id;
            const meta = PRIORIDAD[h.prioridad];
            const activar = () => onSeleccionar(seleccionado === h.id ? null : h.id);
            return (
              <g
                key={h.id}
                data-hallazgo={h.codigo}
                transform={`translate(${punto.x * ESCALA} ${punto.y * ESCALA})`}
                role="button"
                tabIndex={0}
                aria-pressed={seleccionado === h.id}
                aria-label={`${h.codigo}: ${h.tipo}, ${meta.etiqueta} · ${meta.plazo}, en ${h.zona?.nombre ?? "zona sin ubicar"}`}
                className="cursor-pointer outline-none"
                onClick={(ev) => {
                  ev.stopPropagation();
                  activar();
                }}
                onKeyDown={(ev: KeyboardEvent) => {
                  if (ev.key === "Enter" || ev.key === " ") {
                    ev.preventDefault();
                    activar();
                  }
                }}
                onFocus={() => setEnfocado(h.id)}
                onBlur={() => setEnfocado(null)}
              >
                {resaltado && <circle r={20} fill="none" stroke={azul.azul} strokeWidth={2.5} />}
                <circle
                  r={15}
                  fill={neutro.superficie}
                  stroke={semaforo[h.prioridad].fill}
                  strokeWidth={2}
                  strokeDasharray={h.estado === "propuesto" ? "4 3" : undefined}
                />
                <FormaSemaforo prioridad={h.prioridad} />
              </g>
            );
          })}
        </g>
      )}
    </svg>
  );
}

/** `tenue`: instalación fuera del recinto elegido. `titulo`: qué es y dónde está (3.25), al pasar el mouse. */
function Elemento({
  capa,
  elemento,
  tenue = false,
  titulo = null,
  onTocar,
}: {
  capa: CapaPlanoId;
  elemento: ElementoPlano;
  tenue?: boolean;
  titulo?: string | null;
  onTocar?: () => void;
}) {
  const estilo = ESTILO_LINEA[capa];
  const tinta = color[capa];
  const opacidad = tenue ? 0.18 : undefined;
  const tocar = onTocar
    ? {
        className: "cursor-pointer",
        onClick: (ev: { stopPropagation: () => void }) => {
          ev.stopPropagation();
          onTocar();
        },
      }
    : {};
  const pista = titulo ? <title>{titulo}</title> : null;
  if (elemento.forma === "linea") {
    return (
      <polyline
        points={puntosSvg(elemento.puntos, ESCALA)}
        fill="none"
        stroke={tinta}
        strokeWidth={estilo.ancho}
        strokeDasharray={estilo.guiones}
        strokeLinecap={capa === "electrica" ? "round" : "butt"}
        strokeLinejoin="round"
        opacity={opacidad}
        {...tocar}
      >
        {pista}
      </polyline>
    );
  }
  // Equipo (luminaria, enchufe, WC, rejilla): relleno lleno con borde blanco, para que se vea chico y claro.
  if (esEquipo(capa, elemento)) {
    return (
      <polygon points={puntosSvg(elemento.puntos, ESCALA)} fill={tinta} fillOpacity={0.9} stroke={neutro.superficie} strokeWidth={1} opacity={opacidad} {...tocar}>
        {pista}
      </polygon>
    );
  }
  const instalacion = RELLENO[capa] < 1 && capa !== "arquitectura";
  return (
    <polygon
      points={puntosSvg(elemento.puntos, ESCALA)}
      fill={tinta}
      fillOpacity={RELLENO[capa]}
      stroke={instalacion ? tinta : "none"}
      strokeWidth={instalacion ? 1.5 : 0}
      strokeDasharray={instalacion ? estilo.guiones : undefined}
      opacity={opacidad}
      {...tocar}
    >
      {pista}
    </polygon>
  );
}

/** Octágono rojo, triángulo amarillo o círculo verde, centrado en (0, 0). */
function FormaSemaforo({ prioridad }: { prioridad: Prioridad }) {
  const fill = semaforo[prioridad].fill;
  const forma = PRIORIDAD[prioridad].forma;
  return (
    <g transform="translate(-11 -11) scale(1.375)" aria-hidden>
      {forma === "octagono" && <polygon points="5,1 11,1 15,5 15,11 11,15 5,15 1,11 1,5" fill={fill} />}
      {forma === "triangulo" && <polygon points="8,1.5 15,14.5 1,14.5" fill={fill} strokeLinejoin="round" />}
      {forma === "circulo" && <circle cx={8} cy={8} r={6.5} fill={fill} />}
    </g>
  );
}
