"use client";

import type { Encargo } from "@trenoma/contracts";
import { buttonVariants } from "@trenoma/ui";
import Link from "next/link";
import { useState, useTransition } from "react";
import { encargo as decidirEncargo, type Resultado } from "@/app/(obra)/reportar/acciones";
import { PorCerrar, type Decidir } from "@/components/agente/encargo";
import { Avisos, NoSePudo } from "@/components/aprobar/avisos";
import { Refrescar } from "@/components/refrescar";
import { SIN_CONFIRMAR } from "@/lib/agente/api";

export function PantallaCerrar({ encargos, obraId, aviso, error }: { encargos: Encargo[]; obraId: string | null; aviso: string | null; error: string | null }) {
  const [guardando, iniciar] = useTransition();
  const [resultado, setResultado] = useState<Resultado | null>(null);
  if (error) return <NoSePudo error={error} />;

  const decidir: Decidir = (id, entrada) => {
    setResultado(null);
    iniciar(async () => setResultado(await decidirEncargo(id, entrada).catch(() => ({ ok: false, mensaje: SIN_CONFIRMAR }))));
  };

  return (
    <div className="flex flex-col gap-4">
      <Refrescar />
      <div>
        <p>
          {encargos.length === 0
            ? "Ningún trabajo espera que lo cierres. Aparecen aquí cuando la persona avisa que terminó."
            : encargos.length === 1
              ? "1 trabajo terminado espera tu visto bueno."
              : `${encargos.length} trabajos terminados esperan tu visto bueno.`}
        </p>
        {aviso && <p className="mt-1 text-sm text-muted-foreground">{aviso}</p>}
      </div>
      <Avisos resultado={resultado} />
      {encargos.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-lg border border-border bg-card p-4">
          <p>¿Terminaron algo y nadie avisó? Ciérralo tocando el hallazgo en el plano.</p>
          <Link href={obraId ? `/plano?${new URLSearchParams({ obra: obraId })}` : "/plano"} className={buttonVariants({ variant: "secondary" })}>
            Ver plano
          </Link>
        </div>
      ) : (
        // Apaga todos los botones mientras se guarda: un doble toque no decide dos veces.
        <fieldset disabled={guardando} aria-busy={guardando} className="grid min-w-0 items-start gap-4 md:grid-cols-2">
          <legend className="sr-only">Trabajos por cerrar</legend>
          {encargos.map((e) => (
            <PorCerrar key={e.id} e={e} decidir={decidir} />
          ))}
        </fieldset>
      )}
    </div>
  );
}
