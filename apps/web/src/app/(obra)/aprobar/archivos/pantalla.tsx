"use client";

import { buttonVariants, Card, Field, Input } from "@trenoma/ui";
import { Database, Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { FilaArchivo } from "@/app/(obra)/db/pantalla";
import { NoSePudo } from "@/components/aprobar/avisos";
import { filtrarArchivos, ORIGEN, SIN_FILTRO, type OrigenArchivo } from "@/lib/archivos/reglas";
import type { PantallaArchivos } from "@/lib/archivos/servidor";

const SELECT =
  "h-11 w-full rounded-md border border-input bg-card px-3 text-base text-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/20";

export function PantallaArchivosObra({ archivos, obras, trabajadores, personas, yo, aviso, error }: PantallaArchivos) {
  const [texto, setTexto] = useState("");
  const [origen, setOrigen] = useState<OrigenArchivo | "todos">("todos");
  const visibles = useMemo(() => filtrarArchivos(archivos, { ...SIN_FILTRO, texto, origen }), [archivos, texto, origen]);
  if (error) return <NoSePudo error={error} />;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p>Lo que se ha subido para esta obra y para toda la empresa, lo más nuevo primero.</p>
          {aviso && <p className="mt-1 text-sm text-muted-foreground">{aviso}</p>}
        </div>
        <Link href="/db" className={buttonVariants({ variant: "secondary" })}>
          <Database aria-hidden /> Subir o editar en DB
        </Link>
      </div>

      <div className="grid gap-3 md:grid-cols-[2fr_1fr]">
        <Field label="Buscar">
          {(p) => (
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input {...p} type="search" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Nombre, tipo o persona" className="pl-10" />
            </div>
          )}
        </Field>
        <Field label="Origen">
          {(p) => (
            <select {...p} value={origen} onChange={(e) => setOrigen(e.target.value as OrigenArchivo | "todos")} className={SELECT}>
              <option value="todos">Todos</option>
              {Object.entries(ORIGEN).map(([o, nombre]) => (
                <option key={o} value={o}>
                  {nombre}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>

      <h2 className="text-xl" aria-live="polite">
        {visibles.length === 1 ? "1 archivo" : `${visibles.length} archivos`}
      </h2>
      {visibles.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border-strong p-8 text-center text-muted-foreground">
          {archivos.length === 0 ? "Esta obra todavía no tiene archivos." : "Ningún archivo calza con los filtros."}
        </p>
      ) : (
        <Card className="divide-y divide-border">
          {visibles.map((a) => (
            <FilaArchivo key={a.id} archivo={a} obras={obras} trabajadores={trabajadores} personas={personas} carpetas={[]} yo={yo} />
          ))}
        </Card>
      )}
    </div>
  );
}
