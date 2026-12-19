"use client";

import { cn } from "@trenoma/ui";
import { ChartColumn, ClipboardCheck, Database, FolderKanban, History, Map, MessageSquare, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { RutaSeccion } from "@/lib/secciones";

const ICONO = {
  "/proyectos": FolderKanban,
  "/reportar": MessageSquare,
  "/aprobar": ClipboardCheck,
  "/plano": Map,
  "/indicadores": ChartColumn,
  "/registro": History,
  "/db": Database,
  "/ajustes": Settings,
} as const;

/** Abajo en el celular, a mano del pulgar; arriba en pantallas grandes. */
export function Navegacion({ secciones }: { secciones: { ruta: RutaSeccion; etiqueta: string; escritorio?: boolean }[] }) {
  const actual = usePathname();
  return (
    <nav
      aria-label="Secciones"
      className="order-last flex print:hidden border-t border-border bg-card pb-[env(safe-area-inset-bottom)] md:order-none md:gap-2 md:border-t-0 md:border-b md:px-4 md:pb-0"
    >
      {secciones.map(({ ruta, etiqueta, escritorio }) => {
        const Icono = ICONO[ruta];
        // /plano/cad sigue siendo la sección Plano.
        const activa = actual === ruta || actual.startsWith(`${ruta}/`);
        return (
          <Link
            key={ruta}
            href={ruta}
            aria-current={activa ? "page" : undefined}
            className={cn(
              "flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-sm font-semibold transition-colors hover:bg-muted md:min-h-11 md:flex-none md:flex-row md:gap-2 md:px-3",
              escritorio && "max-md:hidden",
              activa
                ? "bg-primary-soft text-primary-ink shadow-[inset_0_2px_0_var(--color-foreground)] hover:bg-primary-soft md:shadow-[inset_0_-2px_0_var(--color-foreground)]"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icono className="size-5" aria-hidden />
            {etiqueta}
          </Link>
        );
      })}
    </nav>
  );
}
