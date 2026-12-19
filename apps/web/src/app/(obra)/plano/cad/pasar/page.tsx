import { API } from "@trenoma/contracts";
import { buttonVariants } from "@trenoma/ui";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SubirCad } from "@/components/cad/subir-cad";
import { SinObra } from "@/components/sin-obra";
import { cadDePantalla } from "@/lib/cad/servidor";
import { faltaObra, obraActual } from "@/lib/obra";
import { exigirSeccion } from "@/lib/sesion";
import { PasarCad } from "./pasar-cad";

/**
 * 3.23 · «Añadir plano CAD» (desde Proyectos o Planos CAD): subir el .dwg/.dxf de la construcción y pasarlo
 * al plano, eligiendo a qué capa va cada capa del dibujo (muros, cañerías, canales eléctricos, ductos…).
 */
export default async function AnadirPlanoCad({ searchParams }: { searchParams: Promise<{ obra?: string; id?: string }> }) {
  const token = await exigirSeccion("/plano");
  if (!API.planoDesdeCad.roles.includes(token.rol)) redirect("/plano/cad");
  const falta = await faltaObra(token);
  if (falta) return <SinObra seccion="Añadir plano CAD" falta={falta} />;
  const { obra: pedida, id } = await searchParams;
  const obra = await obraActual(pedida);
  const { lista, dibujo, aviso, puedeSubir } = await cadDePantalla({ obraId: obra?.id ?? null, id, rol: token.rol });
  const elegido = id ? dibujo : null;
  const aqui = (otro: string) => `/plano/cad/pasar?${new URLSearchParams({ ...(obra ? { obra: obra.id } : {}), id: otro })}`;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div>
          <h1 className="text-3xl">Añadir plano CAD</h1>
          {obra && <p className="text-muted-foreground">{obra.nombre}</p>}
        </div>
        <Link href="/proyectos" className={buttonVariants({ variant: "secondary", size: "md" })}>
          <ArrowLeft aria-hidden /> Proyectos
        </Link>
      </div>
      {aviso && (
        <p role="status" className="rounded-md border border-border bg-muted px-3 py-2">
          {aviso}
        </p>
      )}
      {elegido && obra ? (
        <PasarCad key={elegido.id} dibujo={elegido} obraId={obra.id} puede={puedeSubir} />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          <div className="flex flex-col gap-3">
            <p>
              1. Sube el plano de la construcción. 2. Revisa a qué capa va cada capa del dibujo: muros, cañerías, canales eléctricos,
              ductos o recintos. 3. Pásalo al plano: queda en 2D y 3D, con sus instalaciones, listo para los reportes.
            </p>
            {puedeSubir && obra && <SubirCad obraId={obra.id} destino={`/plano/cad/pasar?obra=${encodeURIComponent(obra.id)}&id=`} />}
          </div>
          {lista.length > 0 && (
            <div className="flex flex-col gap-2">
              <h2 className="text-lg">O usa uno ya subido</h2>
              <ul className="flex flex-col divide-y divide-border rounded-lg border border-border bg-card">
                {lista.map((d) => (
                  <li key={d.id}>
                    <Link href={aqui(d.id)} className="flex min-h-14 flex-col justify-center px-3 py-2 hover:bg-muted">
                      <span className="font-medium">{d.nombre}</span>
                      <span className="dato text-xs text-muted-foreground">{d.capas.length} capas · {d.entidades} elementos</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
