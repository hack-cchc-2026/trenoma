"use client";

import { buttonVariants, cn } from "@trenoma/ui";
import { ChartColumn, Database, FolderKanban, Menu } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

const ICONO = { "/indicadores": ChartColumn, "/db": Database, "/proyectos": FolderKanban } as const;

/**
 * En el celular, las secciones que no caben en la barra de abajo van en un solo botón "Más",
 * para que el encabezado deje a la vista la obra, la empresa y el rol.
 */
export function MenuMas({ enlaces }: { enlaces: { ruta: keyof typeof ICONO; etiqueta: string }[] }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const actual = usePathname();
  // El layout no se vuelve a montar al navegar: cierra el menú al cambiar de página.
  useEffect(() => {
    if (ref.current) ref.current.open = false;
  }, [actual]);
  if (!enlaces.length) return null;
  return (
    <details ref={ref} className="relative md:hidden">
      <summary
        className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "cursor-pointer list-none [&::-webkit-details-marker]:hidden")}
        aria-label="Más secciones"
      >
        <Menu aria-hidden />
      </summary>
      <nav
        aria-label="Más secciones"
        className="absolute top-full right-0 z-40 mt-2 flex w-56 flex-col rounded-lg border border-border bg-card p-1"
      >
        {enlaces.map(({ ruta, etiqueta }) => {
          const Icono = ICONO[ruta];
          const activa = actual === ruta || actual.startsWith(`${ruta}/`);
          return (
            <Link
              key={ruta}
              href={ruta}
              aria-current={activa ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center gap-3 rounded-md px-3 text-base font-medium transition-colors hover:bg-muted",
                activa && "bg-primary-soft text-primary-ink",
              )}
            >
              <Icono className="size-5" aria-hidden />
              {etiqueta}
            </Link>
          );
        })}
      </nav>
    </details>
  );
}
