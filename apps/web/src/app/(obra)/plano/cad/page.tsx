import { buttonVariants } from "@trenoma/ui";
import { ArrowLeft, ArrowRight } from "lucide-react";
import Link from "next/link";
import { ListaCad } from "@/components/cad/lista-cad";
import { SubirCad } from "@/components/cad/subir-cad";
import { VisorCad } from "@/components/cad/visor-cad";
import { SinObra } from "@/components/sin-obra";
import { cadDePantalla } from "@/lib/cad/servidor";
import { faltaObra, obraActual } from "@/lib/obra";
import { exigirSeccion } from "@/lib/sesion";

/** 3.22: planos CAD de la obra (.dwg y .dxf) en 2D, con sus capas. Se sube desde aquí. */
export default async function PlanosCad({ searchParams }: { searchParams: Promise<{ obra?: string; id?: string }> }) {
  const token = await exigirSeccion("/plano");
  const falta = await faltaObra(token);
  if (falta) return <SinObra seccion="Planos CAD" falta={falta} />;
  const { obra: pedida, id } = await searchParams;
  const obra = await obraActual(pedida);
  const { lista, dibujo, aviso, puedeSubir } = await cadDePantalla({ obraId: obra?.id ?? null, id, rol: token.rol });

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 className="text-3xl">Planos CAD</h1>
        <Link href="/plano" className={buttonVariants({ variant: "secondary", size: "md" })}>
          <ArrowLeft aria-hidden />
          Plano de la obra
        </Link>
      </div>
      {aviso && (
        <p role="status" className="rounded-md border border-border bg-muted px-3 py-2">
          {aviso}
        </p>
      )}

      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-h-0 flex-col gap-2">
          {dibujo ? (
            <>
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h2 className="min-w-0 truncate text-xl" title={dibujo.nombre}>
                  {dibujo.nombre}
                </h2>
                <span className="dato text-xs text-muted-foreground">
                  {[dibujo.version, dibujo.en_metros ? `${fmt(dibujo.ancho)} × ${fmt(dibujo.largo)} m` : `unidades del dibujo`, `${dibujo.entidades} elementos`]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </div>
              {puedeSubir && obra && (
                <Link
                  href={`/plano/cad/pasar?obra=${encodeURIComponent(obra.id)}&id=${encodeURIComponent(dibujo.id)}`}
                  className={buttonVariants({ variant: "secondary", size: "sm", className: "self-start" })}
                >
                  <ArrowRight aria-hidden /> Pasar al plano de la obra
                </Link>
              )}
              <VisorCad key={dibujo.id} dibujo={dibujo} className="min-h-[480px] flex-1" />
              {dibujo.avisos.length > 0 && (
                <ul aria-label="Avisos del plano" className="flex flex-col gap-1 text-sm">
                  {dibujo.avisos.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <section className="flex flex-col items-start gap-2 rounded-lg border border-border bg-card p-5">
              <h2 className="text-xl">Esta construcción todavía no tiene planos CAD</h2>
              <p>
                {puedeSubir
                  ? "Sube el .dwg de AutoCAD o un .dxf para verlo aquí con sus capas."
                  : "Pídele a la jefa de obra o a oficina técnica que suba el .dwg o .dxf de la obra."}
              </p>
            </section>
          )}
        </div>
        <aside className="flex flex-col gap-3">
          {puedeSubir && obra && <SubirCad obraId={obra.id} />}
          <ListaCad lista={lista} seleccionado={dibujo?.id ?? null} obraId={obra?.id ?? null} puedeBorrar={puedeSubir} />
        </aside>
      </div>
    </div>
  );
}

const fmt = (n: number) => n.toLocaleString("es-CL", { maximumFractionDigits: 1 });
