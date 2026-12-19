import { API } from "@trenoma/contracts";
import { buttonVariants, Encabezado } from "@trenoma/ui";
import { LogOut } from "lucide-react";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { salir } from "@/app/login/acciones";
import { BurbujaChat } from "@/components/chat/burbuja-chat";
import { MenuMas } from "@/components/menu-mas";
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
        // En el celular la marca queda solo con el ícono, para que se lean la obra, la empresa y el rol.
        className="print:hidden max-sm:gap-2 max-sm:px-3 max-sm:[&>span:first-child>span:last-child]:hidden"
        acciones={
          <>
          <MenuMas
            enlaces={[
              ...(secciones.some((s) => s.ruta === "/indicadores") ? [{ ruta: "/indicadores" as const, etiqueta: "Indicadores" }] : []),
              { ruta: "/db", etiqueta: "DB · archivos y trabajadores" },
              { ruta: "/proyectos", etiqueta: "Proyectos" },
            ]}
          />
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
      {conChat && <div className="print:hidden"><BurbujaChat nombre={token.nombre.split(" ")[0]!} obraId={obra?.id ?? null} persona={token.sub} puedeDecidir={API.decidir.roles.includes(token.rol)} /></div>}
    </div>
  );
}
