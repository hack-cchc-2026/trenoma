import { API } from "@trenoma/contracts";
import { buttonVariants, cn } from "@trenoma/ui";
import { FileStack, PencilRuler } from "lucide-react";
import Link from "next/link";
import { PlanoConLista } from "@/components/plano";
import { Refrescar } from "@/components/refrescar";
import { SinObra } from "@/components/sin-obra";
import { marcoEjemplos, planosEjemplo } from "@/ejemplos/planos";
import { faltaObra } from "@/lib/obra";
import { exigirSeccion } from "@/lib/sesion";
import { planoDePantalla } from "@/lib/plano/servidor";

/** 1.2, 1.7 y 2.3: visor 2D y 3D con capas y semáforo, y la lista priorizada del día. */
export default async function PlanoObra({ searchParams }: { searchParams: Promise<{ obra?: string; ejemplo?: string; ver?: string }> }) {
  const token = await exigirSeccion("/plano");
  const falta = await faltaObra(token);
  if (falta) return <SinObra seccion="Plano de la obra" falta={falta} />;
  const { obra, ejemplo, ver } = await searchParams;
  const { plano, hallazgos, aviso, ejemplo: elegido, conDecisiones, obraId } = await planoDePantalla({ obraId: obra, ejemplo, empresaId: token.empresa_id });

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 p-3 sm:p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="text-3xl">Plano de la obra</h1>
          {/* 3.22: los .dwg y .dxf de la obra, aparte del plano generado. */}
          <Link href="/plano/cad" className={buttonVariants({ variant: "secondary", size: "md" })}>
            <FileStack aria-hidden />
            Planos CAD
          </Link>
          {/* 3.23: editar recintos, muros e instalaciones. */}
          {API.guardarPlano.roles.includes(token.rol) && (
            <Link
              href={elegido ? `/plano/editar?ejemplo=${elegido}` : obraId ? `/plano/editar?obra=${encodeURIComponent(obraId)}` : "/plano/editar"}
              className={buttonVariants({ variant: "secondary", size: "md" })}
            >
              <PencilRuler aria-hidden />
              Editar plano
            </Link>
          )}
        </div>
        {elegido && (
          <nav aria-label="Planos de ejemplo" className="flex gap-1 max-sm:-mx-3 max-sm:w-[calc(100%+1.5rem)] max-sm:overflow-x-auto max-sm:px-3 sm:flex-wrap">
            {planosEjemplo.map((p) => (
              <Link
                key={p.id}
                href={`/plano?ejemplo=${p.id}`}
                aria-current={p.id === elegido ? "page" : undefined}
                className={cn(
                  "flex min-h-11 shrink-0 items-center rounded-md border px-3 text-sm font-medium whitespace-nowrap transition-colors",
                  p.id === elegido ? "border-foreground bg-foreground text-background" : "border-border bg-card hover:bg-muted",
                )}
              >
                {p.corto}
              </Link>
            ))}
          </nav>
        )}
      </div>
      {/* Lo que reporta el capataz aparece solo. */}
      <Refrescar />
      <PlanoConLista
        key={plano.id}
        plano={plano}
        hallazgos={hallazgos}
        aviso={aviso}
        marco={elegido ? marcoEjemplos : undefined}
        obraId={obraId}
        inicial={typeof ver === "string" ? ver : null}
        puedeDecidir={conDecisiones && API.decidir.roles.includes(token.rol)}
      />
    </div>
  );
}
