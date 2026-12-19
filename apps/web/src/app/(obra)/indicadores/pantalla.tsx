import { cn, Indicador, PRIORIDAD, SemaforoBadge, SemaforoIcono } from "@trenoma/ui";
import Link from "next/link";
import type { ReactNode } from "react";
import {
  AYUDA_SERVICIO,
  duracion,
  ETIQUETA_SERVICIO,
  nombrePiso,
  porcentaje,
  PRIORIDADES,
  SERVICIOS,
  type Cuenta,
  type Indicadores,
  type ZonaIndicador,
} from "@/lib/indicadores/calculo";
import { EJEMPLOS_INDICADORES, type PantallaIndicadores as Datos } from "@/lib/indicadores/servidor";
import { ZONA_HORARIA } from "@/lib/plano/semaforo";

/** Recintos que se ven de entrada; el resto queda en "Ver todos". */
const RECINTOS_A_LA_VISTA = 6;

const RELLENO = { rojo: "bg-rojo", amarillo: "bg-amarillo", verde: "bg-verde" } as const;
const SUAVE = { rojo: "bg-rojo-suave", amarillo: "bg-amarillo-suave", verde: "bg-verde-suave" } as const;

const pct = (parte: number, total: number) => (total > 0 ? `${(100 * parte) / total}%` : "0%");
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

function cuando(iso: string): string {
  return new Intl.DateTimeFormat("es-CL", {
    timeZone: ZONA_HORARIA,
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
}

export function PantallaIndicadores({ indicadores, obraNombre, calculadoEn, ejemplo, aviso, error }: Datos) {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 py-4 md:py-6">
      <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div>
          <h1 className="text-3xl">Indicadores</h1>
          {!error && (
            <p className="mt-1">
              {obraNombre ?? "Sin obra"} · al {cuando(calculadoEn)}
            </p>
          )}
          {aviso && <p className="mt-1 text-sm text-muted-foreground">{aviso}</p>}
        </div>
        {ejemplo && (
          <nav aria-label="Datos de ejemplo" className="flex flex-wrap gap-1">
            {EJEMPLOS_INDICADORES.map((e) => (
              <Link
                key={e.id}
                href={`/indicadores?ejemplo=${e.id}`}
                aria-current={e.id === ejemplo ? "page" : undefined}
                className={cn(
                  "flex min-h-11 items-center rounded-md border px-3 text-sm font-medium transition-colors",
                  e.id === ejemplo ? "border-foreground bg-foreground text-background" : "border-border bg-card hover:bg-muted",
                )}
              >
                {e.corto}
              </Link>
            ))}
          </nav>
        )}
      </header>

      {error ? (
        <p role="alert" className="rounded-md border border-destructive bg-card px-3 py-2.5 text-destructive">
          {error}
        </p>
      ) : !indicadores || indicadores.total === 0 ? (
        <p className="rounded-lg border border-border bg-card p-4">
          Todavía no hay hallazgos en esta obra. Los indicadores aparecen cuando el capataz reporta desde terreno.
        </p>
      ) : (
        <Tablero i={indicadores} />
      )}
    </div>
  );
}

function Tablero({ i }: { i: Indicadores }) {
  const { cumplimiento: c } = i;
  const s = c.porServicio;
  return (
    <>
      <section aria-label="Resumen" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Indicador etiqueta="Abiertos" valor={i.abiertos} detalle={`${i.porAprobar} por aprobar`} />
        <Indicador etiqueta="Vencidos" valor={i.vencidos} detalle={i.vencidos === 0 ? "Todo en plazo" : `de ${plural(i.abiertos, "abierto", "abiertos")}`} />
        <Indicador
          etiqueta="Cerrados a tiempo"
          valor={porcentaje(c.cumplidoPct)}
          detalle={s.cumplido + s.atrasado === 0 ? "Sin cerrados todavía" : `${s.cumplido} de ${plural(s.cumplido + s.atrasado, "cerrado", "cerrados")}`}
        />
        <Indicador
          etiqueta="Cierre (mediana)"
          valor={duracion(i.cierreGeneral.medianaHoras)}
          detalle={i.cierreGeneral.cerrados ? `Promedio ${duracion(i.cierreGeneral.promedioHoras)}` : "Sin cerrados todavía"}
        />
      </section>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <PorColor i={i} />
        <Cumplimiento i={i} />
      </div>
      <TiempoDeCierre i={i} />
      <PorZona i={i} />
    </>
  );
}

function Seccion({ titulo, ayuda, children, className }: { titulo: string; ayuda?: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn("flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-card p-4", className)}>
      <div>
        <h2 className="text-xl">{titulo}</h2>
        {ayuda && <p className="mt-0.5 text-sm text-muted-foreground">{ayuda}</p>}
      </div>
      {children}
    </section>
  );
}

/** Abiertos (color lleno) y cerrados (color suave) de cada prioridad, en la misma escala. */
function PorColor({ i }: { i: Indicadores }) {
  const max = Math.max(1, ...i.porColor.map((c) => c.abiertos + c.cerrados));
  return (
    <Seccion titulo="Por color del semáforo" ayuda="Barra llena: abiertos. Barra clara: cerrados.">
      <ul className="flex flex-col gap-4">
        {i.porColor.map((c) => (
          <li key={c.prioridad} className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SemaforoBadge prioridad={c.prioridad} size="md" />
              <span className="dato text-sm">
                {plural(c.abiertos, "abierto", "abiertos")} · {plural(c.cerrados, "cerrado", "cerrados")}
              </span>
            </div>
            <div className="flex h-3 overflow-hidden rounded-sm bg-muted" aria-hidden>
              <span className={RELLENO[c.prioridad]} style={{ width: pct(c.abiertos, max) }} />
              <span className={SUAVE[c.prioridad]} style={{ width: pct(c.cerrados, max) }} />
            </div>
            <p className="text-sm text-muted-foreground">
              {[
                c.porAprobar > 0 && `${c.porAprobar} por aprobar`,
                c.vencidos > 0 && plural(c.vencidos, "vencido", "vencidos"),
                c.rechazados > 0 && plural(c.rechazados, "rechazado", "rechazados"),
              ]
                .filter(Boolean)
                .join(" · ") || "Nada pendiente de decidir ni vencido"}
            </p>
          </li>
        ))}
      </ul>
    </Seccion>
  );
}

function Medidor({ etiqueta, parte, total, detalle }: { etiqueta: string; parte: number; total: number; detalle: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-semibold">{etiqueta}</span>
        <span className="font-display text-2xl tabular-nums">{porcentaje(total ? parte / total : null)}</span>
      </div>
      <div
        role="meter"
        aria-label={etiqueta}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={parte}
        className="h-2.5 overflow-hidden rounded-sm bg-muted"
      >
        <div className="h-full bg-foreground" style={{ width: pct(parte, total) }} />
      </div>
      <p className="text-sm text-muted-foreground">{detalle}</p>
    </div>
  );
}

/** Nivel de servicio en gris y negro: rojo, amarillo y verde quedan para la prioridad. */
function Cumplimiento({ i }: { i: Indicadores }) {
  const { porServicio: s, porColor } = i.cumplimiento;
  const cerrados = s.cumplido + s.atrasado;
  const abiertos = s.a_tiempo + s.por_vencer + s.vencido;
  return (
    <Seccion titulo="Nivel de servicio" ayuda="Rojo vence al terminar el día del reporte, amarillo en 7 días y verde en 30.">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2">
        <Medidor
          etiqueta="Cerrados a tiempo"
          parte={s.cumplido}
          total={cerrados}
          detalle={cerrados ? `${plural(s.cumplido, "cumplido", "cumplidos")} y ${plural(s.atrasado, "atrasado", "atrasados")}` : "Sin cerrados todavía"}
        />
        <Medidor
          etiqueta="Abiertos en plazo"
          parte={s.a_tiempo + s.por_vencer}
          total={abiertos}
          detalle={abiertos ? `${s.por_vencer} por vencer y ${plural(s.vencido, "vencido", "vencidos")}` : "Sin abiertos"}
        />
      </div>
      <div className="-mx-1 overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">Hallazgos por color y nivel de servicio</caption>
          <thead>
            <tr className="border-b border-border">
              <th scope="col" className="px-1 py-2 text-left font-normal text-muted-foreground">
                <span className="sr-only">Color</span>
              </th>
              {SERVICIOS.map((sv) => (
                <th key={sv} scope="col" title={AYUDA_SERVICIO[sv]} className="rotulo px-1 py-2 text-right align-bottom font-normal text-muted-foreground max-sm:text-[0.625rem] max-sm:tracking-normal">
                  {ETIQUETA_SERVICIO[sv]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {PRIORIDADES.map((p) => (
              <tr key={p} className="border-b border-border">
                <th scope="row" className="px-1 py-2 text-left font-semibold">
                  <span className="flex items-center gap-1.5">
                    <SemaforoIcono prioridad={p} className="size-3.5" />
                    {PRIORIDAD[p].etiqueta}
                  </span>
                </th>
                {SERVICIOS.map((sv) => (
                  <Celda key={sv} n={porColor[p][sv]} fuerte={sv === "vencido" || sv === "atrasado"} />
                ))}
              </tr>
            ))}
            <tr>
              <th scope="row" className="px-1 py-2 text-left font-semibold">
                Total
              </th>
              {SERVICIOS.map((sv) => (
                <Celda key={sv} n={s[sv]} fuerte={sv === "vencido" || sv === "atrasado"} />
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </Seccion>
  );
}

function Celda({ n, fuerte }: { n: number; fuerte: boolean }) {
  return (
    <td className={cn("dato px-1 py-2 text-right text-sm", n === 0 ? "text-muted-foreground" : fuerte && "font-bold underline decoration-2 underline-offset-4")}>
      {n}
    </td>
  );
}

/** Cuánto se demoran en cerrar, comparado con el plazo de cada color. La raya vertical es el plazo. */
function TiempoDeCierre({ i }: { i: Indicadores }) {
  return (
    <Seccion titulo="Tiempo de cierre" ayuda="Desde que se reporta hasta que la jefa lo cierra. La raya marca el plazo del color.">
      <ul className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {i.cierre.map((c) => {
          const uso = c.usoMedianoPlazo;
          return (
            <li key={c.prioridad} className="flex flex-col gap-2 rounded-md border border-border p-3">
              <div className="flex items-center justify-between gap-2">
                <SemaforoBadge prioridad={c.prioridad} />
                <span className="text-sm text-muted-foreground">Plazo: {c.plazo}</span>
              </div>
              {c.cerrados === 0 ? (
                <p className="text-sm text-muted-foreground">Sin cerrados todavía.</p>
              ) : (
                <>
                  <dl className="grid grid-cols-2 gap-2">
                    <div>
                      <dt className="rotulo text-muted-foreground">Mediana</dt>
                      <dd className="font-display text-2xl tabular-nums">{duracion(c.medianaHoras)}</dd>
                    </div>
                    <div>
                      <dt className="rotulo text-muted-foreground">Promedio</dt>
                      <dd className="font-display text-2xl tabular-nums">{duracion(c.promedioHoras)}</dd>
                    </div>
                  </dl>
                  {uso !== null && (
                    <div aria-hidden className="relative h-2.5 rounded-sm bg-muted">
                      {/* La barra llega hasta 2 veces el plazo; la raya está en la mitad. */}
                      <div className={cn("h-full rounded-sm", RELLENO[c.prioridad])} style={{ width: `${Math.min(uso, 2) * 50}%` }} />
                      <span className="absolute inset-y-[-3px] left-1/2 w-0.5 bg-foreground" />
                    </div>
                  )}
                  <p className="text-sm">
                    {uso !== null && <>La mediana usa el {porcentaje(uso)} del plazo. </>}
                    <span className="text-muted-foreground">
                      {c.aTiempo} a tiempo, {plural(c.atrasados, "atrasado", "atrasados")}.
                    </span>
                  </p>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </Seccion>
  );
}

/** Abiertos por color, como barra apilada con su conteo y forma al lado. */
function Apilada({ cuenta, max }: { cuenta: Cuenta; max: number }) {
  return (
    <div className="flex h-2.5 overflow-hidden rounded-sm bg-muted" aria-hidden>
      {PRIORIDADES.map((p) => (
        <span key={p} className={RELLENO[p]} style={{ width: pct(cuenta[p], max) }} />
      ))}
    </div>
  );
}

function Conteo({ cuenta }: { cuenta: Cuenta }) {
  const hay = PRIORIDADES.filter((p) => cuenta[p] > 0);
  if (hay.length === 0) return <span className="text-sm text-muted-foreground">Sin abiertos</span>;
  return (
    <span className="flex items-center gap-2.5">
      {hay.map((p) => (
        <span key={p} className="dato flex items-center gap-1 text-sm">
          <SemaforoIcono prioridad={p} className="size-3" />
          <span className="sr-only">{PRIORIDAD[p].etiqueta}:</span>
          {/* La palabra a la vista, no solo el color: «Hoy 3». */}
          <span className="font-sans text-muted-foreground">{PRIORIDAD[p].plazo}</span>
          {cuenta[p]}
        </span>
      ))}
    </span>
  );
}

function PorZona({ i }: { i: Indicadores }) {
  const maxPiso = Math.max(1, ...i.pisos.map((p) => p.totalAbiertos));
  const maxZona = Math.max(1, ...i.zonas.map((z) => z.totalAbiertos));
  const vista = i.zonas.slice(0, RECINTOS_A_LA_VISTA);
  const resto = i.zonas.slice(RECINTOS_A_LA_VISTA);
  return (
    <Seccion titulo="Por zona" ayuda="Abiertos por piso y recinto. Primero lo vencido, después lo rojo y lo que más se repite.">
      <div className="grid grid-cols-1 gap-6 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="flex flex-col gap-3">
          <h3 className="rotulo text-muted-foreground">Pisos</h3>
          <ul className="flex flex-col gap-3">
            {i.pisos.map((p) => (
              <li key={p.nivel ?? "sin"} className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{nombrePiso(p.nivel)}</span>
                  <Conteo cuenta={p.abiertos} />
                </div>
                <Apilada cuenta={p.abiertos} max={maxPiso} />
                <p className="text-sm text-muted-foreground">
                  {[
                    plural(p.totalAbiertos, "abierto", "abiertos"),
                    p.vencidos > 0 && plural(p.vencidos, "vencido", "vencidos"),
                    p.nivel !== null && plural(p.recintos, "recinto con hallazgos", "recintos con hallazgos"),
                    `${p.total} en total`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col gap-3">
          <h3 className="rotulo text-muted-foreground">Recintos</h3>
          <ol className="flex flex-col divide-y divide-border">
            {vista.map((z, n) => (
              <FilaZona key={z.clave} z={z} n={n + 1} max={maxZona} />
            ))}
          </ol>
          {resto.length > 0 && (
            <details className="group">
              <summary className="flex min-h-11 cursor-pointer items-center rounded-md border border-border px-3 text-sm font-medium hover:bg-muted">
                <span className="group-open:hidden">Ver {plural(resto.length, "recinto más", "recintos más")}</span>
                <span className="hidden group-open:inline">Ver menos</span>
              </summary>
              <ol start={RECINTOS_A_LA_VISTA + 1} className="mt-1 flex flex-col divide-y divide-border">
                {resto.map((z, n) => (
                  <FilaZona key={z.clave} z={z} n={RECINTOS_A_LA_VISTA + n + 1} max={maxZona} />
                ))}
              </ol>
            </details>
          )}
        </div>
      </div>
    </Seccion>
  );
}

function FilaZona({ z, n, max }: { z: ZonaIndicador; n: number; max: number }) {
  return (
    <li className="flex gap-3 py-2.5">
      <span className="dato w-5 shrink-0 pt-0.5 text-right text-sm text-muted-foreground">{n}</span>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <span className="min-w-0">
            <span className="font-semibold">{z.nombre}</span>
            {z.codigo && <span className="dato ml-2 text-sm text-muted-foreground">{z.codigo}</span>}
          </span>
          <Conteo cuenta={z.abiertos} />
        </div>
        {z.totalAbiertos > 0 && <Apilada cuenta={z.abiertos} max={max} />}
        <p className="text-sm text-muted-foreground">
          {[
            z.vencidos > 0 && <strong key="v" className="font-semibold text-foreground">{plural(z.vencidos, "vencido", "vencidos")}</strong>,
            z.nivel !== null ? nombrePiso(z.nivel) : "Falta confirmar dónde es",
            z.cerrados > 0 && plural(z.cerrados, "cerrado", "cerrados"),
            `${z.total} en total`,
          ]
            .filter(Boolean)
            .flatMap((parte, k) => (k === 0 ? [parte] : [" · ", parte]))}
        </p>
      </div>
    </li>
  );
}
