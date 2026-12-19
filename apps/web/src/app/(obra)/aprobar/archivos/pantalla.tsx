"use client";

import { buttonVariants } from "@trenoma/ui";
import { Database } from "lucide-react";
import Link from "next/link";
import { NoSePudo } from "@/components/aprobar/avisos";
import { ExploradorArchivos } from "@/components/archivos/explorador";
import { claveDeRuta } from "@/lib/archivos/reglas";
import type { PantallaArchivos } from "@/lib/archivos/servidor";

export function PantallaArchivosObra({ aviso, error, archivos, personas, obras, trabajadores, yo }: PantallaArchivos) {
  if (error) return <NoSePudo error={error} />;
  return (
    <div className="flex flex-col gap-4">
      <div>
        <p>Lo de esta obra y lo que vale para toda la empresa.</p>
        {aviso && <p className="mt-1 text-sm text-muted-foreground">{aviso}</p>}
      </div>
      <ExploradorArchivos
        {...{ archivos, personas, obras, trabajadores, yo }}
        acciones={(ruta) => (
          <Link href={ruta.length > 0 ? `/db?carpeta=${claveDeRuta(ruta)}` : "/db"} className={buttonVariants({ variant: "secondary" })}>
            <Database aria-hidden /> Subir o editar en DB
          </Link>
        )}
      />
    </div>
  );
}
