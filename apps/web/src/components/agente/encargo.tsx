"use client";

import type { Encargo, EntradaEncargo } from "@trenoma/contracts";
import { Button, Field, Input, SemaforoBadge } from "@trenoma/ui";
import { Check, Send, Sparkles } from "lucide-react";
import { useState } from "react";

/** Tarjetas de lo que la jefa decide sobre un encargo. Las usan el panel de Reportar y la sección Aprobar. */

export type Decidir = (id: string, entrada: EntradaEncargo) => void;

export function TituloEncargo({ e }: { e: Encargo }) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <SemaforoBadge prioridad={e.hallazgo.prioridad} />
        <span className="dato text-sm">{e.hallazgo.codigo}</span>
      </div>
      <h4 className="mt-2 text-lg leading-tight">{e.hallazgo.tipo}</h4>
      <p className="dato text-sm text-muted-foreground">{e.hallazgo.lugar ?? "Sin ubicar en el plano"}</p>
    </>
  );
}

/** A quién más consideró el agente, y por qué. */
export function OtrosCandidatos({ e }: { e: Encargo }) {
  const otros = e.candidatos.filter((c) => !c.elegido);
  if (otros.length === 0) return null;
  return (
    <details className="mt-2">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold underline underline-offset-4">A quién más miró</summary>
      <ul className="flex flex-col gap-2 border-l border-border pl-3">
        {otros.map((c) => (
          <li key={c.trabajador.id}>
            <p className="font-semibold">{c.trabajador.nombre}</p>
            <p className="text-sm text-muted-foreground">{c.razones.join(", ")}</p>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function PorAprobar({ e, decidir }: { e: Encargo; decidir?: Decidir }) {
  return (
    <article className="borde-propuesta rounded-lg bg-card p-4">
      <p className="rotulo mb-2 flex items-center gap-1.5">
        <Sparkles className="size-3.5" aria-hidden /> Propuesta del agente
      </p>
      <TituloEncargo e={e} />
      <p className="mt-3">
        Propongo a <strong>{e.trabajador.nombre}</strong>. {e.motivo}
      </p>
      <OtrosCandidatos e={e} />
      {decidir && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => decidir(e.id, { accion: "aprobar" })}>
            <Check aria-hidden /> Aprobar
          </Button>
          <Button variant="secondary" onClick={() => decidir(e.id, { accion: "deshacer" })}>
            Elegir yo
          </Button>
        </div>
      )}
    </article>
  );
}

export function PorCerrar({ e, decidir }: { e: Encargo; decidir?: Decidir }) {
  const [falta, setFalta] = useState<string | null>(null);
  return (
    <article className="rounded-lg border border-border bg-card p-4">
      <TituloEncargo e={e} />
      <p className="mt-3">
        <strong>{e.trabajador.nombre}</strong> dice que terminó.
      </p>
      {e.con_foto && (
        // eslint-disable-next-line @next/next/no-img-element -- pide sesión: el optimizador de Next no la tiene
        <img src={`/reportar/encargo/${encodeURIComponent(e.id)}`} alt={`Cómo quedó ${e.hallazgo.codigo}, según ${e.trabajador.nombre}`} className="mt-3 max-h-80 w-full rounded-md border border-border object-contain" />
      )}
      {e.revision ? (
        <p className="mt-3">
          <span className="rotulo mb-0.5 flex items-center gap-1.5">
            <Sparkles className="size-3.5" aria-hidden /> Lo que ve el agente en la foto
          </span>
          {e.revision}
        </p>
      ) : (
        !e.con_foto && <p className="mt-1 text-sm text-muted-foreground">No mandó foto. Revísalo en terreno antes de cerrar.</p>
      )}
      {decidir && falta === null && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => decidir(e.id, { accion: "cerrar" })}>
            <Check aria-hidden /> Cerrar trabajo
          </Button>
          <Button variant="secondary" onClick={() => setFalta("")}>
            Todavía falta
          </Button>
        </div>
      )}
      {decidir && falta !== null && (
        <form
          className="mt-3 flex flex-col gap-3"
          onSubmit={(ev) => {
            ev.preventDefault();
            if (falta.trim()) decidir(e.id, { accion: "devolver", motivo: falta.trim() });
          }}
        >
          <Field label="Qué falta" ayuda={`El agente se lo manda a ${e.trabajador.nombre}.`}>
            {(props) => <Input {...props} value={falta} onChange={(ev) => setFalta(ev.target.value)} placeholder="Sigue goteando por la unión" maxLength={300} required autoFocus />}
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="secondary">
              <Send aria-hidden /> Devolver trabajo
            </Button>
            <Button variant="ghost" onClick={() => setFalta(null)}>
              Volver
            </Button>
          </div>
        </form>
      )}
    </article>
  );
}
