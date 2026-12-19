"use client";

import type { Encargo, EntradaDecision, EntradaEncargo, Hallazgo } from "@trenoma/contracts";
import { Button, buttonVariants, HallazgoCard, HallazgoFila } from "@trenoma/ui";
import { HardHat, Sparkles, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { encargo as decidirEncargo } from "@/app/(obra)/reportar/acciones";
import { OtrosCandidatos, PorAprobar } from "@/components/agente/encargo";
import { Avisos, NoSePudo } from "@/components/aprobar/avisos";
import { SIN_CONFIRMAR } from "@/lib/agente/api";
import { vistaDeHallazgo } from "@/lib/chat/vista";
import { urlPlano } from "@/lib/enlaces";
import { SIN_RESPUESTA } from "@/lib/hallazgos/decidir";
import type { Propuesta } from "@/lib/hallazgos/propuestas";
import type { CuadrillaOpcion } from "@/lib/hallazgos/servidor";
import { decidir, type Resultado } from "./acciones";
import { FormularioCambiar, FormularioRechazar } from "./formularios";

/** Cada cuánto se buscan reportes nuevos con la pantalla abierta. */
const CADA_MS = 20_000;

export interface Bandeja {
  propuestas: Propuesta[];
  /** Trabajos ya aprobados donde la persona no pudo y el agente propone a otra. */
  reemplazos: Encargo[];
  cuadrillas: CuadrillaOpcion[];
  obraId: string | null;
  aviso: string | null;
  error: string | null;
  /** Hallazgo que se abre al entrar, si sigue esperando. */
  inicial: string | null;
}

export function BandejaAprobar({ propuestas, reemplazos, cuadrillas, obraId, aviso, error, inicial }: Bandeja) {
  const hallazgos = propuestas.map((p) => p.hallazgo);
  const router = useRouter();
  const [guardando, iniciar] = useTransition();
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [formulario, setFormulario] = useState<"cambiar" | "rechazar" | null>(null);
  const detalle = useRef<HTMLDivElement>(null);

  // La selección queda fija: si llega un reporte más urgente, la tarjeta no cambia justo cuando se va a tocar Aprobar.
  const primero = hallazgos[0]?.id ?? null;
  const [elegido, setElegido] = useState(() => (hallazgos.some((h) => h.id === inicial) ? inicial : primero));
  const propuesta = propuestas.find((p) => p.hallazgo.id === elegido);
  const actual = propuesta?.hallazgo;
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

  function enviarEncargo(id: string, entrada: EntradaEncargo, listo?: string) {
    setResultado(null);
    iniciar(async () => {
      const r = await decidirEncargo(id, entrada).catch(() => ({ ok: false, mensaje: SIN_CONFIRMAR }));
      setResultado(r.ok && listo ? { ok: true, mensaje: listo } : r);
      if (r.ok) irAlDetalle();
    });
  }

  /** Con alguien elegido por el agente se aprueba ese encargo: si cambió mientras se miraba, el servicio lo rechaza. */
  function aprobar({ hallazgo: h, encargo }: Propuesta) {
    if (!encargo) return enviar(h, { accion: "aprobar" });
    const { trabajador } = encargo;
    enviarEncargo(encargo.id, { accion: "aprobar" }, `Aprobaste ${h.codigo}: ${trabajador.nombre}, ${h.asignacion_propuesta!.cuadrilla.nombre}. El agente le avisa.`);
  }

  /** Con una propuesta abierta, el plano la muestra elegida: su piso, su capa y su color. */
  const verPlano = () => router.push(urlPlano(obraId, actual?.id));
  const registro = obraId ? `/registro?${new URLSearchParams({ obra: obraId })}` : "/registro";

  if (error) return <NoSePudo error={error} />;

  return (
    <div ref={detalle} tabIndex={-1} className="flex flex-col gap-4 outline-none">
      <div>
        <p>
          {hallazgos.length === 0
            ? "No hay propuestas por revisar. Aparecen aquí solas cuando alguien reporta desde terreno."
            : hallazgos.length === 1
              ? "1 propuesta espera tu decisión."
              : `${hallazgos.length} propuestas esperan tu decisión.`}
        </p>
        {aviso && <p className="mt-1 text-sm text-muted-foreground">{aviso}</p>}
      </div>

      <Avisos resultado={resultado} />
      {/* Después de decidir, el paso siguiente: queda en el registro (el guion va de Aprobar a Registro). */}
      {resultado?.ok && actual && (
        <Link href={registro} className={buttonVariants({ variant: "secondary", className: "self-start" })}>
          Ver en registro
        </Link>
      )}

      {!actual && (
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={verPlano}>
            Ver plano
          </Button>
          <Link href={registro} className={buttonVariants({ variant: "secondary" })}>
            Ver registro
          </Link>
        </div>
      )}

      {propuesta && actual && (
        <div className="grid items-start gap-6 md:grid-cols-[minmax(0,1fr)_20rem] lg:gap-8">
          {/* El fieldset apaga todos los botones mientras se guarda: un doble toque no decide dos veces. */}
          <fieldset disabled={guardando} aria-busy={guardando} className="flex min-w-0 flex-col gap-4">
            <legend className="dato mb-2 text-sm">{actual.codigo}</legend>
            <HallazgoCard
              hallazgo={vistaDeHallazgo(actual)}
              puedeAprobar={formulario === null && actual.asignacion_propuesta !== null}
              onAprobar={() => aprobar(propuesta)}
              onCambiar={() => setFormulario("cambiar")}
              onRechazar={() => setFormulario("rechazar")}
              onVerEnPlano={actual.zona && formulario === null ? verPlano : undefined}
            />

            {formulario === null && propuesta.encargo && (
              <section className="borde-propuesta rounded-lg bg-card p-4">
                <h2 className="rotulo flex items-center gap-1.5">
                  <Sparkles className="size-3.5" aria-hidden /> Por qué {propuesta.encargo.trabajador.nombre}
                </h2>
                <p className="mt-1">{propuesta.encargo.motivo}</p>
                <OtrosCandidatos e={propuesta.encargo} />
              </section>
            )}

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
                guardada={propuesta.guardada}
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

      {reemplazos.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl">Cambio de persona</h2>
          <p>Ya aprobaste estos trabajos, pero quien los tenía no puede o no respondió.</p>
          <fieldset disabled={guardando} aria-busy={guardando} className="grid min-w-0 items-start gap-3 md:grid-cols-2">
            <legend className="sr-only">Personas propuestas de reemplazo</legend>
            {reemplazos.map((e) => (
              <PorAprobar key={e.id} e={e} decidir={enviarEncargo} />
            ))}
          </fieldset>
        </section>
      )}
    </div>
  );
}
