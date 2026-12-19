"use client";

import { Button, buttonVariants, Card, EstadoBadge, Field, Input, ORDEN_PRIORIDAD, PRIORIDAD, SemaforoBadge } from "@trenoma/ui";
import { ChevronDown, Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { NoSePudo } from "@/components/aprobar/avisos";
import { SolucionHallazgo } from "@/components/plano/detalle-hallazgo";
import { Refrescar } from "@/components/refrescar";
import { ETAPAS, etapaDe, filtrarReportes, SIN_FILTRO_REPORTES, type FiltroReportes, type Reporte } from "@/lib/hallazgos/reportes";
import { etiquetaServicio, nivelDeServicio } from "@/lib/plano/semaforo";
import { cuandoLegible } from "@/lib/registro/cuando";

const DE_A = 30;
const SELECT =
  "h-11 w-full rounded-md border border-input bg-card px-3 text-base text-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/20";

interface Props {
  reportes: Reporte[];
  obraId: string | null;
  aviso: string | null;
  error: string | null;
  /** Hora del servidor, para que el navegador escriba las mismas horas. */
  ahora: string;
}

export function PantallaReportes({ reportes, obraId, aviso, error, ahora: ahoraIso }: Props) {
  const [filtro, setFiltro] = useState<FiltroReportes>(SIN_FILTRO_REPORTES);
  const [cuantos, setCuantos] = useState(DE_A);
  const visibles = useMemo(() => filtrarReportes(reportes, filtro), [reportes, filtro]);
  const cambiar = (parte: Partial<FiltroReportes>) => {
    setFiltro((f) => ({ ...f, ...parte }));
    setCuantos(DE_A);
  };
  if (error) return <NoSePudo error={error} />;
  const ahora = new Date(ahoraIso);

  return (
    <div className="flex flex-col gap-4">
      {/* Más lento que las decisiones: aquí solo se mira, y cada vuelta firma de nuevo las fotos. */}
      <Refrescar cadaMs={60_000} />
      <div>
        <p>Todo lo que se ha reportado en esta obra y en qué va.</p>
        {aviso && <p className="mt-1 text-sm text-muted-foreground">{aviso}</p>}
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-[2fr_1fr_1fr]">
        <Field label="Buscar" className="col-span-2 md:col-span-1">
          {(p) => (
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input {...p} type="search" value={filtro.texto} onChange={(e) => cambiar({ texto: e.target.value })} placeholder="Código, lugar o persona" className="pl-10" />
            </div>
          )}
        </Field>
        <Field label="Estado">
          {(p) => (
            <select {...p} value={filtro.etapa} onChange={(e) => cambiar({ etapa: e.target.value as FiltroReportes["etapa"] })} className={SELECT}>
              <option value="todas">Todos</option>
              {Object.entries(ETAPAS).map(([etapa, nombre]) => (
                <option key={etapa} value={etapa}>
                  {nombre}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Prioridad">
          {(p) => (
            <select {...p} value={filtro.prioridad} onChange={(e) => cambiar({ prioridad: e.target.value as FiltroReportes["prioridad"] })} className={SELECT}>
              <option value="todas">Todas</option>
              {ORDEN_PRIORIDAD.map((c) => (
                <option key={c} value={c}>
                  {PRIORIDAD[c].etiqueta} · {PRIORIDAD[c].plazo}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>

      <h2 className="text-xl" aria-live="polite">
        {visibles.length === 1 ? "1 reporte" : `${visibles.length} reportes`}
      </h2>

      {visibles.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border-strong p-8 text-center text-muted-foreground">
          {reportes.length === 0 ? "Todavía nadie reporta en esta obra." : "Ningún reporte calza con los filtros."}
        </p>
      ) : (
        <Card className="divide-y divide-border">
          {visibles.slice(0, cuantos).map((r) => (
            <FilaReporte key={r.hallazgo.id} reporte={r} obraId={obraId} ahora={ahora} />
          ))}
        </Card>
      )}
      {visibles.length > cuantos && (
        <Button variant="secondary" className="self-center" onClick={() => setCuantos((n) => n + DE_A)}>
          Ver más
        </Button>
      )}
    </div>
  );
}

function FilaReporte({ reporte: { hallazgo: h, avance }, obraId, ahora }: { reporte: Reporte; obraId: string | null; ahora: Date }) {
  const etapa = etapaDe(h);
  const abierto = etapa === "propuesto" || etapa === "en_trabajo";
  const ir = (ruta: string, extra: Record<string, string> = {}) => {
    const q = new URLSearchParams({ ...(obraId && { obra: obraId }), ...extra }).toString();
    return q ? `${ruta}?${q}` : ruta;
  };
  return (
    <details className="group">
      <summary className="flex cursor-pointer list-none items-start gap-3 p-4 hover:bg-muted [&::-webkit-details-marker]:hidden">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <SemaforoBadge prioridad={h.prioridad} />
            <EstadoBadge estado={h.estado} />
            <span className="dato text-sm">{h.codigo}</span>
          </div>
          <h3 className="mt-2 text-lg leading-tight">{h.tipo}</h3>
          <p className="dato text-sm text-muted-foreground">{h.zona ? `${h.zona.codigo} · ${h.zona.nombre.split(" · ").at(-1)}` : "Sin ubicar en el plano"}</p>
          <p className="mt-1">{avance}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Reportó {h.reportado_por.nombre} · {cuandoLegible(h.creado_en, ahora)}
            {abierto && ` · ${etiquetaServicio(nivelDeServicio(h, ahora))}`}
          </p>
        </div>
        <ChevronDown className="mt-1 size-5 shrink-0 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="flex flex-col gap-3 px-4 pb-4">
        {h.texto && <blockquote>“{h.texto}”</blockquote>}
        {h.foto_url && (
          // eslint-disable-next-line @next/next/no-img-element -- enlace firmado de Storage
          <img src={h.foto_url} alt={`Foto: ${h.tipo}`} loading="lazy" className="max-h-96 w-full rounded-md border border-border object-contain" />
        )}
        <SolucionHallazgo hallazgo={h} />
        {h.aprobado_por && h.aprobado_en && (
          <p className="text-sm text-muted-foreground">
            Aprobó {h.aprobado_por.nombre} · {cuandoLegible(h.aprobado_en, ahora)}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {etapa === "propuesto" && (
            <Link href={ir("/aprobar", { ver: h.id })} className={buttonVariants({ variant: "secondary" })}>
              Decidir
            </Link>
          )}
          {h.zona && (
            <Link href={ir("/plano")} className={buttonVariants({ variant: "secondary" })}>
              Ver en plano
            </Link>
          )}
        </div>
      </div>
    </details>
  );
}
