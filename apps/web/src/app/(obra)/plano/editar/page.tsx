import { API } from "@trenoma/contracts";
import { buttonVariants } from "@trenoma/ui";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SinObra } from "@/components/sin-obra";
import { faltaObra } from "@/lib/obra";
import { planoDePantalla } from "@/lib/plano/servidor";
import { exigirSeccion } from "@/lib/sesion";
import { Editor } from "./editor";

/** 3.23 · Editar el plano de la obra: recintos, muros, pilares, cañerías, canales eléctricos y ductos. */
export default async function EditarPlano({ searchParams }: { searchParams: Promise<{ obra?: string; ejemplo?: string }> }) {
  const token = await exigirSeccion("/plano");
  if (!API.guardarPlano.roles.includes(token.rol)) redirect("/plano");
  const falta = await faltaObra(token);
  if (falta) return <SinObra seccion="Editar plano" falta={falta} />;
  const { obra, ejemplo } = await searchParams;
  const pantalla = await planoDePantalla({ obraId: obra, ejemplo });
  const deEjemplo = !pantalla.obraId;
  const volver = pantalla.ejemplo ? `/plano?ejemplo=${pantalla.ejemplo}` : "/plano";

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 className="text-3xl">Editar plano</h1>
        <Link href={volver} className={buttonVariants({ variant: "secondary", size: "md" })}>
          <ArrowLeft aria-hidden /> Volver al plano
        </Link>
      </div>
      <Editor
        key={pantalla.plano.id}
        plano={pantalla.plano}
        ejemplo={pantalla.ejemplo ?? undefined}
        aviso={
          pantalla.ejemplo
            ? "Modo de ejemplo: los cambios quedan en este servidor hasta que se reinicie."
            : deEjemplo
              ? `${pantalla.aviso ?? ""} No se puede guardar hasta que la construcción tenga su plano.`
              : null
        }
      />
    </div>
  );
}
