"use client";

import { Button } from "@trenoma/ui";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

/** Vuelve a pedir los datos de la pantalla. */
export function Reintentar() {
  const router = useRouter();
  const [cargando, iniciar] = useTransition();
  return (
    <Button onClick={() => iniciar(() => router.refresh())} disabled={cargando}>
      {cargando ? "Reintentando…" : "Reintentar"}
    </Button>
  );
}
