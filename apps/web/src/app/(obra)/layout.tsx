import { buttonVariants, Encabezado } from "@trenoma/ui";
import { FolderKanban, LogOut } from "lucide-react";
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
  return (
    <div className="flex h-dvh flex-col">
      <Encabezado
        {...await nombresDe(token)}
        rol={token.rol}
        acciones={
          <>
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
      <Navegacion secciones={seccionesDe(token.rol).map(({ ruta, etiqueta, escritorio }) => ({ ruta, etiqueta, escritorio }))} />
      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</main>
    </div>
  );
}
