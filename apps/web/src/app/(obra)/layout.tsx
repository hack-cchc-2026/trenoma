import { API } from "@trenoma/contracts";
import { buttonVariants, Encabezado } from "@trenoma/ui";
import { ChartColumn, Database, FolderKanban, LogOut } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { salir } from "@/app/login/acciones";
import { BurbujaChat } from "@/components/chat/burbuja-chat";
import { Navegacion } from "@/components/navegacion";
import { obraActual } from "@/lib/obra";
import { seccionesDe } from "@/lib/secciones";
import { nombresDe, obtenerSesion } from "@/lib/sesion";

export default async function LayoutObra({ children }: { children: ReactNode }) {
  const token = await obtenerSesion();
  if (!token) redirect("/login");
  const secciones = seccionesDe(token.rol);
  // 3.24: la burbuja del chat, para los roles que hablan con el agente.
  const conChat = API.chat.roles.includes(token.rol);
  const obra = conChat ? await obraActual().catch(() => null) : null;
  return (
    <div className="flex h-dvh flex-col print:block print:h-auto">
      <Encabezado
        {...await nombresDe(token)}
        rol={token.rol}
        className="print:hidden"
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
            href="/db"
            className={buttonVariants({ variant: "ghost", size: "icon", className: "md:hidden" })}
            aria-label="DB: archivos y trabajadores"
          >
            <Database aria-hidden />
          </Link>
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
      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto print:block print:overflow-visible">{children}</main>
      {conChat && <div className="print:hidden"><BurbujaChat nombre={token.nombre.split(" ")[0]!} obraId={obra?.id ?? null} persona={token.sub} /></div>}
    </div>
  );
}
