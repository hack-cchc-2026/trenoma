import { buttonVariants, Encabezado } from "@trenoma/ui";
import { ChartColumn, FolderKanban, LogOut } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { salir } from "@/app/login/acciones";
import { Navegacion } from "@/components/navegacion";
import { seccionesDe } from "@/lib/secciones";
import { nombresDe, obtenerSesion } from "@/lib/sesion";

export default async function LayoutObra({ children }: { children: ReactNode }) {
  const token = await obtenerSesion();
  if (!token) redirect("/login");
  const secciones = seccionesDe(token.rol);
  return (
    <div className="flex h-dvh flex-col">
      <Encabezado
        {...await nombresDe(token)}
        rol={token.rol}
        acciones={
          <>
          {secciones.some((s) => s.ruta === "/indicadores") && (
            <Link
              href="/indicadores"
              className={buttonVariants({ variant: "ghost", size: "icon", className: "md:hidden" })}
              aria-label="Indicadores de la obra"
            >
              <ChartColumn aria-hidden />
            </Link>
          )}
          <Link
            href="/proyectos"
            className={buttonVariants({ variant: "ghost", size: "icon", className: "md:hidden" })}
            aria-label="Proyectos y construcciones"
          >
            <FolderKanban aria-hidden />
          </Link>
          <form action={salir}>
            <button type="submit" className={buttonVariants({ variant: "ghost", size: "icon" })} aria-label="Salir">
              <LogOut aria-hidden />
            </button>
          </form>
          </>
        }
      />
      <Navegacion secciones={secciones.map(({ ruta, etiqueta, escritorio }) => ({ ruta, etiqueta, escritorio }))} />
      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</main>
    </div>
  );
}
