"use client";

import type { NodoCarpeta } from "@trenoma/contracts";
import { Button, Card, cn, Field, Input } from "@trenoma/ui";
import { Camera, ChevronRight, FileText, Folder, FolderOpen, HardHat, Map as IconoPlano, Search, Sparkles, X } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, type MouseEvent, type ReactNode } from "react";
import {
  archivosEn,
  buscarArchivos,
  buscarCarpetas,
  carpetasDe,
  claveDeRuta,
  deObra,
  rutaDeClave,
  subcarpetas,
  type ArchivoVista,
  type CarpetaVista,
  type FiltroObra,
} from "@/lib/archivos/reglas";
import type { PantallaArchivos } from "@/lib/archivos/servidor";
import { FilaArchivo } from "./fila";
import { SELECT } from "./piezas";

/** Qué hay en cada carpeta de la entrada, para quien llega por primera vez. */
const DE_QUE_TRATA: Record<string, string> = {
  trabajadores: "Una carpeta por persona: contratos, exámenes y licencias",
  documentos: "Los de la empresa y los que escribe el agente",
  planos: "CAD, láminas y modelos",
  fotos: "Las que llegaron con cada reporte",
};

function IconoCarpeta({ ruta, className }: { ruta: NodoCarpeta[]; className?: string }) {
  const [raiz, segunda] = ruta;
  const Comp =
    raiz?.id === "trabajadores"
      ? HardHat
      : raiz?.id === "planos"
        ? IconoPlano
        : raiz?.id === "fotos"
          ? Camera
          : segunda?.id === "ia"
            ? Sparkles
            : segunda
              ? Folder
              : FileText;
  return <Comp className={className} aria-hidden />;
}

const cuantos = (n: number) => (n === 0 ? "Sin archivos" : n === 1 ? "1 archivo" : `${n} archivos`);

type Props = Pick<PantallaArchivos, "archivos" | "personas" | "obras" | "trabajadores" | "yo"> & {
  /** Muestra el filtro de construcción. En Aprobar no va: ya es una sola obra. */
  elegirObra?: boolean;
  /** Botones de la pantalla, según la carpeta abierta. */
  acciones?: (ruta: NodoCarpeta[]) => ReactNode;
};

/**
 * Archivos en carpetas, con un buscador que mira en todas. La carpeta abierta va en la dirección (`?carpeta=`): se puede
 * compartir y el botón Atrás vuelve a la anterior.
 */
export function ExploradorArchivos({ archivos, personas, obras, trabajadores, yo, elegirObra = false, acciones }: Props) {
  const camino = usePathname();
  const parametros = useSearchParams();
  const [texto, setTexto] = useState("");
  const [obra, setObra] = useState<FiltroObra>("todas");
  const carpetas = useMemo(() => carpetasDe(archivos), [archivos]);
  const lista = useMemo(() => deObra(archivos, obra), [archivos, obra]);

  // `?archivo=` llega desde el chat: abre la carpeta de ese archivo y lo marca.
  const pedido = parametros.get("archivo");
  const marcado = pedido ? (archivos.find((a) => a.id === pedido) ?? null) : null;
  const clave = parametros.get("carpeta");
  const ruta = useMemo(() => marcado?.ruta ?? rutaDeClave(clave, lista, trabajadores), [marcado, clave, lista, trabajadores]);
  const buscando = texto.trim() !== "";
  const hijas = useMemo(
    () => (buscando ? buscarCarpetas(lista, texto, trabajadores) : subcarpetas(lista, ruta, trabajadores)),
    [buscando, lista, texto, trabajadores, ruta],
  );
  const suyos = useMemo(() => {
    if (buscando) return buscarArchivos(lista, texto);
    const aqui = archivosEn(lista, ruta);
    return marcado ? [marcado, ...aqui.filter((a) => a !== marcado)] : aqui;
  }, [buscando, lista, texto, ruta, marcado]);

  const direccion = (destino: NodoCarpeta[]) => {
    const p = new URLSearchParams(parametros);
    p.delete("archivo");
    p.delete("carpeta");
    const resto = p.toString();
    const c = destino.length > 0 ? `carpeta=${claveDeRuta(destino)}` : "";
    const q = [resto, c].filter(Boolean).join("&");
    return q ? `${camino}?${q}` : camino;
  };
  /** Cambia de carpeta sin volver a pedir los archivos al servidor. Con Ctrl o el botón del medio abre otra pestaña. */
  const abrir = (destino: NodoCarpeta[]) => (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    window.history.pushState(null, "", direccion(destino));
    setTexto("");
  };

  const actual = ruta.at(-1);
  useEffect(() => {
    document.getElementById("carpeta-abierta")?.scrollIntoView({ block: "nearest" });
  }, [clave]);

  return (
    <div className="flex flex-col gap-5">
      <div className={cn("grid gap-3", elegirObra && "md:grid-cols-[2fr_1fr]")}>
        <Field label="Buscar en todas las carpetas">
          {(p) => (
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                {...p}
                type="search"
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                placeholder="Nombre, persona, tipo o código"
                className="pl-10"
              />
            </div>
          )}
        </Field>
        {elegirObra && (
          <Field label="Construcción">
            {(p) => (
              <select {...p} value={obra} onChange={(e) => setObra(e.target.value)} className={SELECT}>
                <option value="todas">Todas</option>
                <option value="empresa">Toda la empresa</option>
                {obras.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.nombre}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
      </div>

      <div id="carpeta-abierta" className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          {!buscando && ruta.length > 0 && (
            <nav aria-label="Carpetas">
              <ol className="flex flex-wrap items-center">
                {[[], ...ruta.slice(0, -1).map((_, i) => ruta.slice(0, i + 1))].map((r) => (
                  <li key={claveDeRuta(r)} className="flex items-center">
                    <a href={direccion(r)} onClick={abrir(r)} className="inline-flex min-h-11 items-center font-semibold text-primary-ink underline underline-offset-4">
                      {r.at(-1)?.nombre ?? "Archivos"}
                    </a>
                    <ChevronRight className="mx-1 size-4 text-muted-foreground" aria-hidden />
                  </li>
                ))}
              </ol>
            </nav>
          )}
          <h2 className="text-2xl" aria-live="polite">
            {buscando ? `Resultados de «${texto.trim()}»` : (actual?.nombre ?? "Carpetas")}
          </h2>
        </div>
        {buscando ? (
          <Button variant="ghost" onClick={() => setTexto("")}>
            <X aria-hidden />
            Limpiar búsqueda
          </Button>
        ) : (
          acciones?.(ruta)
        )}
      </div>

      {hijas.length > 0 && (
        <ul className={cn("grid gap-3 sm:grid-cols-2", ruta.length > 0 && "lg:grid-cols-3")}>
          {hijas.map((c) => (
            <TarjetaCarpeta key={claveDeRuta(c.ruta)} carpeta={c} conRuta={buscando} href={direccion(c.ruta)} alAbrir={abrir(c.ruta)} />
          ))}
        </ul>
      )}

      {suyos.length > 0 ? (
        <section aria-label="Archivos" className="flex flex-col gap-2">
          <p className="rotulo text-muted-foreground">{cuantos(suyos.length)}</p>
          <Card className="divide-y divide-border overflow-hidden">
            {suyos.map((a: ArchivoVista) => (
              <FilaArchivo
                key={a.id}
                archivo={a}
                obras={obras}
                trabajadores={trabajadores}
                personas={personas}
                carpetas={carpetas}
                yo={yo}
                conRuta={buscando}
                destacado={!buscando && a === marcado}
              />
            ))}
          </Card>
        </section>
      ) : (
        hijas.length === 0 && (
          <p className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border-strong p-8 text-center text-muted-foreground">
            <FolderOpen className="size-8" aria-hidden />
            {buscando ? "Nada calza con esa búsqueda. Prueba con menos palabras." : "Esta carpeta está vacía."}
          </p>
        )
      )}
    </div>
  );
}

function TarjetaCarpeta({ carpeta: { ruta, total }, conRuta, href, alAbrir }: { carpeta: CarpetaVista; conRuta: boolean; href: string; alAbrir: (e: MouseEvent) => void }) {
  const padre = ruta.at(-2);
  const detalle = ruta.length === 1 ? DE_QUE_TRATA[ruta[0]!.id] : conRuta && padre ? `En ${padre.nombre}` : null;
  return (
    <li>
      <a
        href={href}
        onClick={alAbrir}
        className="flex h-full min-h-16 items-center gap-3 rounded-lg border border-border bg-card p-4 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/20"
      >
        <IconoCarpeta ruta={ruta} className={cn("size-6 shrink-0", total === 0 ? "text-muted-foreground" : "text-foreground")} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-base font-semibold break-words">{ruta.at(-1)!.nombre}</span>
          {detalle && <span className="text-sm text-muted-foreground">{detalle}</span>}
          <span className="dato text-sm text-muted-foreground">{cuantos(total)}</span>
        </span>
        <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
      </a>
    </li>
  );
}
