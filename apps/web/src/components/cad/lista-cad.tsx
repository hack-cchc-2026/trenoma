"use client";

import type { ResumenDibujoCad } from "@trenoma/contracts";
import { Button, cn } from "@trenoma/ui";
import { Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { borrarPlanoCad } from "@/app/(obra)/plano/cad/acciones";

const fecha = (iso: string) =>
  new Date(iso).toLocaleString("es-CL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "America/Santiago" });

/** Planos CAD de la obra: elegir cuál ver y, para jefa y oficina técnica, borrarlo. */
export function ListaCad({
  lista,
  seleccionado,
  obraId,
  puedeBorrar,
  className,
}: {
  lista: ResumenDibujoCad[];
  seleccionado: string | null;
  obraId: string | null;
  puedeBorrar: boolean;
  className?: string;
}) {
  const router = useRouter();
  const [confirmar, setConfirmar] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendiente, empezar] = useTransition();

  const borrar = (id: string) =>
    empezar(async () => {
      if (!obraId) return;
      const r = await borrarPlanoCad(obraId, id).catch(() => ({ error: "No se sabe si se borró: el servicio de planos no respondió. Recarga la lista y revisa." }));
      if ("error" in r) {
        setError(r.error);
        return;
      }
      setConfirmar(null);
      setError(null);
      router.replace("/plano/cad");
      router.refresh();
    });

  if (!lista.length) return null;
  return (
    <section aria-label="Planos CAD de la obra" className={cn("flex flex-col rounded-lg border border-border bg-card", className)}>
      <h2 className="rotulo border-b border-border px-3 py-2 text-muted-foreground">Planos de la obra · {lista.length}</h2>
      {error && (
        <p role="alert" className="px-3 pt-2 text-sm text-destructive">
          {error}
        </p>
      )}
      <ul className="flex flex-col">
        {lista.map((d) => {
          const activo = d.id === seleccionado;
          return (
            <li key={d.id} className={cn("border-b border-border last:border-b-0", activo && "bg-muted shadow-[inset_3px_0_0_var(--color-foreground)]")}>
              <div className="flex items-start gap-1 p-1">
                <Link
                  href={`/plano/cad?id=${encodeURIComponent(d.id)}`}
                  aria-current={activo ? "page" : undefined}
                  className="flex min-h-11 min-w-0 flex-1 flex-col justify-center rounded-md px-2 py-1.5 hover:bg-muted"
                >
                  <span className="truncate font-medium" title={d.nombre}>
                    {d.nombre}
                  </span>
                  <span className="dato text-xs text-muted-foreground">
                    {d.formato.toUpperCase()} · {d.capas.length} capas · {d.unidades}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {d.subido_por.nombre} · {fecha(d.subido_en)}
                  </span>
                </Link>
                {puedeBorrar && confirmar !== d.id && (
                  <Button variant="ghost" size="icon" aria-label={`Borrar ${d.nombre}`} onClick={() => setConfirmar(d.id)}>
                    <Trash2 aria-hidden />
                  </Button>
                )}
              </div>
              {puedeBorrar && confirmar === d.id && (
                <div className="flex flex-wrap items-center gap-2 px-3 pb-3">
                  <span className="text-sm">¿Borrar este plano de la obra?</span>
                  <Button size="md" variant="destructive" disabled={pendiente} onClick={() => borrar(d.id)}>
                    {pendiente ? "Borrando…" : "Borrar"}
                  </Button>
                  <Button size="md" variant="secondary" disabled={pendiente} onClick={() => setConfirmar(null)}>
                    Cancelar
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
