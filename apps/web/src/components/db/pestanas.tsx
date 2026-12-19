"use client";

import { cn } from "@trenoma/ui";
import { FileText, HardHat } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const PESTANAS = [
  { ruta: "/db", etiqueta: "Archivos", Icono: FileText },
  { ruta: "/db/trabajadores", etiqueta: "Trabajadores", Icono: HardHat },
] as const;

/** Pestañas de la sección DB. La selección va con fondo gris y raya negra, como la barra de secciones. */
export function PestanasDb() {
  const actual = usePathname();
  return (
    <nav aria-label="Partes de la DB" className="flex gap-1 border-b border-border">
      {PESTANAS.map(({ ruta, etiqueta, Icono }) => {
        const activa = actual === ruta || (ruta === "/db" && actual.startsWith("/db/documento/"));
        return (
          <Link
            key={ruta}
            href={ruta}
            aria-current={activa ? "page" : undefined}
            className={cn(
              "flex min-h-11 items-center gap-2 px-4 text-base font-semibold transition-colors hover:bg-muted",
              activa
                ? "bg-primary-soft text-primary-ink shadow-[inset_0_-2px_0_var(--color-foreground)]"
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
