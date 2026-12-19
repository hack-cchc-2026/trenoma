"use client";

import { cn } from "@trenoma/ui";
import { ClipboardCheck, ClipboardList, FolderOpen, Sparkles } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const PESTANAS = [
  { ruta: "/aprobar", etiqueta: "Propuestas", Icono: Sparkles, cuenta: "propuestas" },
  { ruta: "/aprobar/cerrar", etiqueta: "Por cerrar", Icono: ClipboardCheck, cuenta: "cerrar" },
  { ruta: "/aprobar/reportes", etiqueta: "Reportes", Icono: ClipboardList, cuenta: null },
  { ruta: "/aprobar/archivos", etiqueta: "Archivos", Icono: FolderOpen, cuenta: null },
] as const;

/** Cuánto espera una decisión en cada pestaña. null: no se pudo saber, y no se muestra un cero que sería falso. */
export interface Cuentas {
  propuestas: number | null;
  cerrar: number | null;
}

/** Título y submenú de la sección Aprobar. `obra` mantiene la construcción de `?obra=` al cambiar de pestaña. */
export function MarcoAprobar({ cuentas, obra, children }: { cuentas: Cuentas; obra: string | null; children: ReactNode }) {
  const actual = usePathname();
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 py-4 md:py-6">
      <header className="flex flex-col gap-4">
        <h1 className="text-3xl">Aprobar</h1>
        <nav aria-label="Partes de Aprobar" className="flex border-b border-border md:gap-1">
          {PESTANAS.map(({ ruta, etiqueta, Icono, cuenta }) => {
            const activa = actual === ruta;
            const n = cuenta && cuentas[cuenta];
            return (
              <Link
                key={ruta}
                href={obra ? `${ruta}?${new URLSearchParams({ obra })}` : ruta}
                aria-current={activa ? "page" : undefined}
                className={cn(
                  // En el celular las cuatro caben a lo ancho, con el ícono sobre el nombre.
                  "flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-1 text-sm font-semibold transition-colors hover:bg-muted md:min-h-11 md:flex-none md:flex-row md:gap-2 md:px-4 md:text-base",
                  activa ? "bg-primary-soft text-primary-ink shadow-[inset_0_-2px_0_var(--color-foreground)]" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <span className="flex items-center gap-1 md:contents">
                  <Icono className="size-5 shrink-0" aria-hidden />
                  {n ? (
                    <span className="dato rounded-sm bg-primary px-1.5 text-xs leading-5 text-primary-foreground md:order-last">
                      {n}
                      <span className="sr-only"> en espera, </span>
                    </span>
                  ) : null}
                </span>
                <span className="whitespace-nowrap">{etiqueta}</span>
              </Link>
            );
          })}
        </nav>
      </header>
      {children}
    </div>
  );
}
