"use client";

import { Button } from "@trenoma/ui";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

/** Cómo salió lo último que se hizo. Siempre montado: así el lector de pantalla anuncia el resultado. */
export function Avisos({ resultado }: { resultado: { ok: boolean; mensaje: string } | null }) {
  return (
    <>
      <div role="status" className="empty:hidden">
        {resultado?.ok && <p className="rounded-md border border-primary bg-primary-soft px-3 py-2.5 text-primary-ink">{resultado.mensaje}</p>}
      </div>
      <div role="alert" className="empty:hidden">
        {resultado && !resultado.ok && <p className="rounded-md border border-destructive bg-card px-3 py-2.5 text-destructive">{resultado.mensaje}</p>}
      </div>
    </>
  );
}

/** No se pudo leer. Nunca se reemplaza por una lista vacía: parecería que no hay nada pendiente. */
export function NoSePudo({ error }: { error: string }) {
  const router = useRouter();
  const [cargando, iniciar] = useTransition();
  return (
    <div className="flex flex-col items-start gap-4">
      <p role="alert">{error}</p>
      <Button onClick={() => iniciar(() => router.refresh())} disabled={cargando}>
        Reintentar
      </Button>
    </div>
  );
}
