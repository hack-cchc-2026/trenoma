"use client";

import type { EntradaDecision, Hallazgo } from "@trenoma/contracts";
import { Button, HallazgoCard, HallazgoFila } from "@trenoma/ui";
import { HardHat, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { vistaDeHallazgo } from "@/lib/chat/vista";
import { SIN_RESPUESTA } from "@/lib/hallazgos/decidir";
import type { Bandeja } from "@/lib/hallazgos/servidor";
import { decidir, type Resultado } from "./acciones";
import { FormularioCambiar, FormularioRechazar } from "./formularios";

/** Cada cuánto se buscan reportes nuevos con la pantalla abierta. */
const CADA_MS = 20_000;

export function BandejaAprobar({ hallazgos, cuadrillas, obraId, aviso, error }: Bandeja) {
  const router = useRouter();
  const [guardando, iniciar] = useTransition();
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [formulario, setFormulario] = useState<"cambiar" | "rechazar" | null>(null);
  const detalle = useRef<HTMLDivElement>(null);

  // La selección queda fija: si llega un reporte más urgente, la tarjeta no cambia justo cuando se va a tocar Aprobar.
  const primero = hallazgos[0]?.id ?? null;
  const [elegido, setElegido] = useState(primero);
  const actual = hallazgos.find((h) => h.id === elegido);
  if (!actual && elegido !== primero) {
    setElegido(primero);
    setFormulario(null);
  }

  useEffect(() => {
    const reloj = setInterval(() => {
      if (document.visibilityState === "visible" && !guardando) router.refresh();
    }, CADA_MS);
    return () => clearInterval(reloj);
  }, [router, guardando]);

  function irAlDetalle() {
    detalle.current?.focus({ preventScroll: true });
    detalle.current?.scrollIntoView({ block: "start" });
  }

  function elegir(h: Hallazgo) {
    setElegido(h.id);
    setFormulario(null);
    setResultado(null);
    irAlDetalle();
  }

  function enviar(h: Hallazgo, decision: EntradaDecision) {
    setResultado(null);
    iniciar(async () => {
      const r = await decidir(h.id, decision).catch(() => ({ ok: false, mensaje: SIN_RESPUESTA }));
      setResultado(r);
      if (r.ok) {
        setFormulario(null);
        irAlDetalle();
      }
    });
  }

  const verPlano = () => router.push(obraId ? `/plano?${new URLSearchParams({ obra: obraId })}` : "/plano");

  if (error) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col items-start gap-4 px-4 py-8">
        <h1 className="text-3xl">Por aprobar</h1>
        <p role="alert">{error}</p>
        <Button onClick={() => iniciar(() => router.refresh())} disabled={guardando}>
          Reintentar
        </Button>
      </div>
    );
  }

  return (
    <div ref={detalle} tabIndex={-1} className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-4 outline-none md:py-6">
      <header>
        <h1 className="text-3xl">Por aprobar</h1>
        <p className="mt-1">
          {hallazgos.length === 0
            ? "No hay propuestas por revisar. Aparecen aquí solas cuando alguien reporta desde terreno."
            : hallazgos.length === 1
              ? "1 propuesta espera tu decisión."
              : `${hallazgos.length} propuestas esperan tu decisión.`}
        </p>
        {aviso && <p className="mt-1 text-sm text-muted-foreground">{aviso}</p>}
      </header>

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

      {!actual && (
        <Button variant="secondary" onClick={verPlano} className="self-start">
          Ver plano
        </Button>
      )}

      {actual && (
        <div className="grid items-start gap-6 md:grid-cols-[minmax(0,1fr)_20rem] lg:gap-8">
          {/* El fieldset apaga todos los botones mientras se guarda: un doble toque no decide dos veces. */}
          <fieldset disabled={guardando} aria-busy={guardando} className="flex min-w-0 flex-col gap-4">
            <legend className="dato mb-2 text-sm">{actual.codigo}</legend>
            <HallazgoCard
              hallazgo={vistaDeHallazgo(actual)}
              puedeAprobar={formulario === null && actual.asignacion_propuesta !== null}
              onAprobar={() => enviar(actual, { accion: "aprobar" })}
              onCambiar={() => setFormulario("cambiar")}
              onRechazar={() => setFormulario("rechazar")}
              onVerEnPlano={actual.zona && formulario === null ? verPlano : undefined}
            />

            {formulario === null && actual.asignacion_propuesta === null && (
              <>
                <p>El agente no encontró a quién asignarlo. Elige tú la cuadrilla, o recházalo.</p>
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => setFormulario("cambiar")} className="flex-1 sm:flex-none">
                    <HardHat aria-hidden /> Asignar cuadrilla
                  </Button>
                  <Button variant="secondary" onClick={() => setFormulario("rechazar")}>
                    <X aria-hidden /> Rechazar
                  </Button>
                </div>
              </>
            )}

            {formulario === "cambiar" && (
              <FormularioCambiar
                key={actual.id}
                hallazgo={actual}
                cuadrillas={cuadrillas}
                guardando={guardando}
                onVolver={() => setFormulario(null)}
                onEnviar={(d) => enviar(actual, d)}
              />
            )}
            {formulario === "rechazar" && (
              <FormularioRechazar
                key={actual.id}
                hallazgo={actual}
                guardando={guardando}
                onVolver={() => setFormulario(null)}
                onEnviar={(d) => enviar(actual, d)}
              />
            )}

            {actual.foto_url && formulario === null && (
              <details key={actual.id} className="rounded-lg border border-border bg-card">
                <summary className="min-h-11 cursor-pointer px-4 py-2.5 font-semibold">Ver foto grande</summary>
                <img src={actual.foto_url} alt={`Foto: ${actual.tipo}`} className="w-full rounded-b-lg" />
              </details>
            )}
          </fieldset>

          {hallazgos.length > 1 && (
            <nav aria-label="Propuestas por revisar">
              <h2 className="rotulo mb-2">En espera</h2>
              <ul className="flex flex-col gap-1">
                {hallazgos.map((h) => (
                  <li key={h.id}>
                    <HallazgoFila hallazgo={vistaDeHallazgo(h)} seleccionado={h.id === actual.id} onClick={() => elegir(h)} />
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </div>
      )}
    </div>
  );
}
