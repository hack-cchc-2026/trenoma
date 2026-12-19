"use client";

import type { Asignacion, EntradaDecision, Hallazgo } from "@trenoma/contracts";
import { Button, Field, SemaforoSelector, Textarea } from "@trenoma/ui";
import { useEffect, useRef, useState, type FormEvent, type SelectHTMLAttributes } from "react";
import { armarCambio, type ErroresCambio } from "@/lib/hallazgos/decidir";
import type { CuadrillaOpcion } from "@/lib/hallazgos/servidor";

interface Props {
  hallazgo: Hallazgo;
  guardando: boolean;
  onVolver: () => void;
  onEnviar: (decision: EntradaDecision) => void;
}

const marco = "flex flex-col gap-4 rounded-lg border border-border-strong bg-card p-4";

/** Al abrir un formulario, la vista y el foco van a su título: en el celular queda más abajo de la tarjeta. */
function useFocoAlAbrir() {
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    titulo.current?.focus({ preventScroll: true });
    titulo.current?.scrollIntoView({ block: "start" });
  }, []);
  return titulo;
}

/** Selector nativo: en el celular abre la lista grande del sistema. */
function Selector(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className="h-11 w-full rounded-md border border-input bg-card px-3 text-base text-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/20 disabled:opacity-50 aria-invalid:border-destructive"
    />
  );
}

export function FormularioCambiar({ hallazgo: h, guardada, cuadrillas, guardando, onVolver, onEnviar }: Props & { guardada: Asignacion | null; cuadrillas: CuadrillaOpcion[] }) {
  const titulo = useFocoAlAbrir();
  const [prioridad, setPrioridad] = useState(h.prioridad);
  const [cuadrillaId, setCuadrilla] = useState(h.asignacion_propuesta?.cuadrilla.id ?? "");
  const [trabajadorId, setTrabajador] = useState(h.asignacion_propuesta?.trabajador?.id ?? "");
  const [motivo, setMotivo] = useState("");
  const [errores, setErrores] = useState<ErroresCambio>({});
  const trabajadores = [...(cuadrillas.find((c) => c.id === cuadrillaId)?.trabajadores ?? [])].sort(
    (a, b) => Number(b.disponible) - Number(a.disponible) || a.nombre.localeCompare(b.nombre, "es"),
  );

  function guardar(e: FormEvent) {
    e.preventDefault();
    const r = armarCambio(h, { prioridad, cuadrillaId, trabajadorId, motivo }, guardada);
    setErrores(r.errores ?? {});
    if (r.decision) onEnviar(r.decision);
  }

  return (
    <form onSubmit={guardar} noValidate className={marco}>
      <h2 ref={titulo} tabIndex={-1} className="scroll-mt-4 text-xl outline-none">
        {h.asignacion_propuesta ? "Cambiar y aprobar" : "Asignar y aprobar"} {h.codigo}
      </h2>
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold" aria-hidden>
          Prioridad
        </span>
        <SemaforoSelector value={prioridad} onChange={setPrioridad} />
      </div>
      <Field label="Cuadrilla" error={errores.cuadrilla}>
        {(campo) => (
          <Selector
            {...campo}
            value={cuadrillaId}
            onChange={(e) => {
              setCuadrilla(e.target.value);
              setTrabajador("");
            }}
          >
            <option value="" disabled>
              Elige una cuadrilla
            </option>
            {cuadrillas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
                {c.trabajadores.some((t) => t.disponible) ? "" : " (nadie disponible)"}
              </option>
            ))}
          </Selector>
        )}
      </Field>
      <Field label="Trabajador">
        {(campo) => (
          <Selector {...campo} value={trabajadorId} onChange={(e) => setTrabajador(e.target.value)} disabled={!cuadrillaId}>
            <option value="">Que lo defina la cuadrilla</option>
            {trabajadores.map((t) => (
              <option key={t.id} value={t.id}>
                {t.nombre}
                {t.disponible ? "" : " (no disponible)"}
              </option>
            ))}
          </Selector>
        )}
      </Field>
      <Field label="Motivo (obligatorio)" ayuda="Queda en el registro de la obra." error={errores.motivo}>
        {(campo) => (
          <Textarea {...campo} aria-required value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej.: la cuadrilla eléctrica está en la torre B" />
        )}
      </Field>
      {errores.general && (
        <p role="alert" className="text-destructive">
          {errores.general}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className="flex-1 sm:flex-none">
          {guardando ? "Guardando…" : "Aprobar con cambios"}
        </Button>
        <Button variant="secondary" onClick={onVolver}>
          Volver
        </Button>
      </div>
    </form>
  );
}

export function FormularioRechazar({ hallazgo: h, guardando, onVolver, onEnviar }: Props) {
  const titulo = useFocoAlAbrir();
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string>();

  function guardar(e: FormEvent) {
    e.preventDefault();
    const limpio = motivo.trim();
    setError(limpio ? undefined : "Escribe por qué lo rechazas. Queda en el registro.");
    if (limpio) onEnviar({ accion: "rechazar", motivo: limpio });
  }

  return (
    <form onSubmit={guardar} noValidate className={marco}>
      <h2 ref={titulo} tabIndex={-1} className="scroll-mt-4 text-xl outline-none">
        Rechazar {h.codigo}
      </h2>
      <Field label="Motivo (obligatorio)" ayuda="Queda en el registro de la obra." error={error}>
        {(campo) => <Textarea {...campo} aria-required value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej.: ya se reparó ayer" />}
      </Field>
      <div className="flex flex-wrap gap-2">
        {/* Rechazar es `secondary`, nunca `destructive` ni principal (DISENO.md). */}
        <Button type="submit" variant="secondary" className="flex-1 sm:flex-none">
          {guardando ? "Guardando…" : "Rechazar"}
        </Button>
        <Button variant="ghost" onClick={onVolver}>
          Volver
        </Button>
      </div>
    </form>
  );
}
