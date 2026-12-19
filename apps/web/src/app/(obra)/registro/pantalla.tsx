"use client";

import { AgenteEstado, Button, Field, Input, Registro } from "@trenoma/ui";
import { Pause } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { SIN_RESPUESTA_PAUSA } from "@/lib/registro/api";
import type { Bitacora } from "@/lib/registro/servidor";
import { pausar, type Resultado } from "./acciones";

/** Cada cuánto se busca lo nuevo con la pantalla abierta. */
const CADA_MS = 20_000;

export function PantallaRegistro({ items, activo, obraId, aviso, error, puedePausar }: Bitacora & { puedePausar: boolean }) {
  const router = useRouter();
  const [guardando, iniciar] = useTransition();
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [pausando, setPausando] = useState(false);
  const [motivo, setMotivo] = useState("");

  useEffect(() => {
    const reloj = setInterval(() => {
      if (document.visibilityState === "visible" && !guardando) router.refresh();
    }, CADA_MS);
    return () => clearInterval(reloj);
  }, [router, guardando]);

  function cambiar(nuevo: boolean) {
    setResultado(null);
    iniciar(async () => {
      const r = await pausar(nuevo, obraId, nuevo ? null : motivo).catch(() => ({ ok: false, mensaje: SIN_RESPUESTA_PAUSA }));
      setResultado(r);
      if (r.ok) {
        setPausando(false);
        setMotivo("");
      }
    });
  }

  if (error) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col items-start gap-4 px-4 py-8">
        <h1 className="text-3xl">Registro</h1>
        <p role="alert">{error}</p>
        <Button onClick={() => iniciar(() => router.refresh())} disabled={guardando}>
          Reintentar
        </Button>
      </div>
    );
  }

  // Pausar pide confirmar (con motivo opcional); reanudar es directo.
  const alTocar = puedePausar && activo !== null && !pausando && !guardando ? () => (activo ? setPausando(true) : cambiar(true)) : undefined;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-4 md:py-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl">Registro</h1>
          <p className="mt-1">Quién hizo qué, cuándo y por qué. No se edita ni se borra.</p>
          {aviso && <p className="mt-1 text-sm text-muted-foreground">{aviso}</p>}
        </div>
        {activo !== null && <AgenteEstado activo={activo} onToggle={alTocar} />}
      </header>

      {pausando && (
        <form
          className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4"
          onSubmit={(e) => {
            e.preventDefault();
            cambiar(false);
          }}
        >
          <p>Con el agente en pausa, los reportes de terreno no se procesan hasta que lo reanudes.</p>
          <Field label="Motivo (opcional)" ayuda="Queda en el registro junto a tu nombre.">
            {(props) => (
              <Input {...props} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Fin de la jornada" maxLength={200} disabled={guardando} />
            )}
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={guardando}>
              <Pause aria-hidden /> Pausar agente
            </Button>
            <Button type="button" variant="secondary" onClick={() => setPausando(false)} disabled={guardando}>
              Volver
            </Button>
          </div>
        </form>
      )}

      {/* Siempre montados: así el lector de pantalla anuncia el resultado. */}
      <div role="status" className="empty:hidden">
        {resultado?.ok && (
          <p className="rounded-md border border-primary bg-primary-soft px-3 py-2.5 text-primary-ink">{resultado.mensaje}</p>
        )}
      </div>
      <div role="alert" className="empty:hidden">
        {resultado && !resultado.ok && (
          <p className="rounded-md border border-destructive bg-card px-3 py-2.5 text-destructive">{resultado.mensaje}</p>
        )}
      </div>

      {items.length === 0 ? (
        <p>Todavía no hay acciones. Aparecen aquí cuando alguien reporta desde terreno o decide sobre un hallazgo.</p>
      ) : (
        <section className="rounded-lg border border-border bg-card p-4">
          <h2 className="rotulo mb-3">{items.length === 1 ? "1 acción" : `${items.length} acciones`}</h2>
          <Registro items={items} />
        </section>
      )}
    </div>
  );
}
