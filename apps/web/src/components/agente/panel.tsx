"use client";

import type { Autonomia, ClasePaso, Encargo, EntradaEncargo, MensajeAgente, PasoAgente } from "@trenoma/contracts";
import { AgenteEstado, Badge, Button, buttonVariants, cn, Field, Input, SemaforoBadge, SemaforoIcono } from "@trenoma/ui";
import {
  BellRing, Check, CircleAlert, ClipboardCheck, ListOrdered, LogIn, LogOut, MapPin, MessageCircle, Repeat, Send, Sparkles, UserCheck, UserSearch, type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition, type ReactNode } from "react";
import { SIN_CONFIRMAR } from "@/lib/agente/api";
import type { Vivo } from "@/lib/agente/servidor";
import { conversaciones, pendientesDe, personasConFila, totalPendientes, type FilaDePersona } from "@/lib/agente/vista";
import { cuandoLegible } from "@/lib/registro/cuando";
import { asistencia, autonomia as guardarAutonomia, encargo as decidirEncargo, type Resultado } from "@/app/(obra)/reportar/acciones";

const PASOS_A_LA_VISTA = 8;

export interface DatosAgente {
  vivo: Vivo;
  /** Hora del servidor, para que el navegador escriba las mismas horas. */
  ahora: string;
  puedeDecidir: boolean;
  puedeMarcar: boolean;
}
type Hacer = (accion: () => Promise<Resultado>) => void;
type Decidir = (id: string, entrada: EntradaEncargo) => void;

/** 3.28 · Lo que el agente hace en la obra: lo que espera a la jefa, quién está con su fila, los pasos y las conversaciones. */
export function PanelAgente({ vivo: { vista, obraId, aviso, error }, ahora: ahoraIso, puedeDecidir, puedeMarcar, className }: DatosAgente & { className?: string }) {
  const router = useRouter();
  const [guardando, iniciar] = useTransition();
  const [resultado, setResultado] = useState<Resultado | null>(null);
  // relative: los textos solo para lector de pantalla quedan dentro de su propio desplazamiento.
  const caja = cn("relative min-h-0 overflow-y-auto bg-background p-4", className);

  if (!vista) {
    return (
      <aside aria-label="El agente en la obra" className={caja}>
        <h2 className="text-2xl">El agente en la obra</h2>
        <p role="alert" className="mt-2">
          {error}
        </p>
        <Button variant="secondary" className="mt-3" onClick={() => iniciar(() => router.refresh())} disabled={guardando}>
          Reintentar
        </Button>
      </aside>
    );
  }

  const hacer: Hacer = (accion) => {
    setResultado(null);
    iniciar(async () => setResultado(await accion().catch(() => ({ ok: false, mensaje: SIN_CONFIRMAR }))));
  };
  const decidir: Decidir | undefined = puedeDecidir ? (id, entrada) => hacer(() => decidirEncargo(id, entrada)) : undefined;
  const marcar = puedeMarcar ? (id: string, presente: boolean) => hacer(() => asistencia(obraId, id, presente)) : undefined;
  const ahora = new Date(ahoraIso);
  const pendientes = pendientesDe(vista);
  const cuantos = totalPendientes(pendientes);
  const { activas, ausentes } = personasConFila(vista);

  return (
    <aside aria-label="El agente en la obra" className={caja}>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-2xl">El agente en la obra</h2>
        <AgenteEstado activo={vista.activo} />
      </header>
      {aviso && <p className="mt-1 text-sm text-muted-foreground">{aviso}</p>}
      {!vista.activo && (
        <p className="mt-3 rounded-md border border-border-strong bg-muted px-3 py-2.5">
          Está en pausa: no asigna ni le escribe a nadie.{" "}
          <Link href="/registro" className="font-semibold underline underline-offset-4">
            Reanúdalo en Registro
          </Link>
          .
        </p>
      )}

      {/* Siempre montados: así el lector de pantalla anuncia el resultado. */}
      <div role="status" className="mt-3 empty:hidden">
        {resultado?.ok && <p className="rounded-md border border-primary bg-primary-soft px-3 py-2.5 text-primary-ink">{resultado.mensaje}</p>}
      </div>
      <div role="alert" className="mt-3 empty:hidden">
        {resultado && !resultado.ok && <p className="rounded-md border border-destructive bg-card px-3 py-2.5 text-destructive">{resultado.mensaje}</p>}
      </div>

      {/* Apaga todos los botones mientras se guarda: un doble toque no decide dos veces. */}
      <fieldset disabled={guardando} aria-busy={guardando} className="mt-4 flex min-w-0 flex-col gap-8">
        <SelectorAutonomia actual={vista.autonomia} por={vista.autonomia_por?.nombre ?? null} puede={puedeDecidir} alGuardar={(a) => hacer(() => guardarAutonomia(obraId, a))} />

        {(cuantos > 0 || vista.autonomia !== "apagado") && (
          <Seccion titulo={puedeDecidir ? "Te necesita" : "Espera a la jefa de obra"} cuenta={cuantos}>
            {cuantos === 0 && <p>Nada por ahora.</p>}
            {pendientes.aprobar.map((e) => (
              <PorAprobar key={e.id} e={e} decidir={decidir} />
            ))}
            {pendientes.cerrar.map((e) => (
              <PorCerrar key={e.id} e={e} decidir={decidir} />
            ))}
            {pendientes.avisar.map((e) => (
              <PorAvisar key={e.id} e={e} decidir={decidir} />
            ))}
            {pendientes.sinNadie.map((p) => (
              <article key={p.id} className="flex flex-col items-start gap-2 rounded-lg border border-border bg-card p-4">
                <h4 className="text-lg leading-tight">{p.codigo}: no encontré a quién encargárselo</h4>
                {p.por_que && <p>{p.por_que}</p>}
                {puedeDecidir && (
                  <Link href="/aprobar" className={buttonVariants({ variant: "secondary" })}>
                    <ClipboardCheck aria-hidden /> Asignar en Aprobar
                  </Link>
                )}
              </article>
            ))}
          </Seccion>
        )}

        <Seccion titulo="Quién está" cuenta={vista.personas.filter((p) => p.llego_en !== null).length}>
          {activas.length === 0 && (
            <p>Nadie ha marcado llegada hoy. Cada persona le escribe “llegué” al WhatsApp del agente{puedeMarcar ? ", o la marcas tú aquí" : ""}.</p>
          )}
          {activas.map((p) => (
            <Persona key={p.trabajador.id} p={p} ahora={ahora} marcar={marcar} decidir={decidir} />
          ))}
          {ausentes.length > 0 && (
            <details className="rounded-lg border border-border bg-card">
              <summary className="min-h-11 cursor-pointer px-4 py-2.5 font-semibold">{ausentes.length === 1 ? "1 persona no ha llegado" : `${ausentes.length} personas no han llegado`}</summary>
              <ul className="divide-y divide-border border-t border-border">
                {ausentes.map((p) => (
                  <li key={p.trabajador.id} className="flex items-center justify-between gap-3 px-4 py-2">
                    <div className="min-w-0">
                      <p>{p.trabajador.nombre}</p>
                      <p className="text-sm text-muted-foreground">{notaDe(p)}</p>
                    </div>
                    {marcar && p.disponible && (
                      <Button variant="secondary" onClick={() => marcar(p.trabajador.id, true)} aria-label={`Marcar que llegó ${p.trabajador.nombre}`}>
                        <LogIn aria-hidden /> Llegó
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </Seccion>

        <Seccion titulo="Qué ha hecho">
          <Pasos pasos={vista.pasos} ahora={ahora} />
        </Seccion>
        <Seccion titulo="Conversaciones">
          <Conversaciones mensajes={vista.mensajes} ahora={ahora} />
        </Seccion>
      </fieldset>
    </aside>
  );
}

function Seccion({ titulo, cuenta, children }: { titulo: string; cuenta?: number; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className="flex items-baseline gap-2 text-xl">
        {titulo}
        {cuenta !== undefined && cuenta > 0 && <span className="dato text-base text-muted-foreground">{cuenta}</span>}
      </h3>
      {children}
    </section>
  );
}

const OPCIONES: Record<Autonomia, { nombre: string; detalle: string }> = {
  apagado: { nombre: "Solo propone", detalle: "Responde cuando le escriben. No elige a nadie ni manda mensajes por su cuenta." },
  aprobacion: { nombre: "Pregunta todo", detalle: "Elige a quién y prepara el encargo, pero nada parte sin la aprobación de la jefa de obra." },
  por_color: {
    nombre: "Según el color",
    detalle: "Amarillo y verde los asigna y avisa solo, y se pueden deshacer. En rojo pide proteger la zona al tiro, y la reparación espera a la jefa de obra.",
  },
};

function SelectorAutonomia({ actual, por, puede, alGuardar }: { actual: Autonomia; por: string | null; puede: boolean; alGuardar: (a: Autonomia) => void }) {
  const [elegida, setElegida] = useState(actual);
  const [base, setBase] = useState(actual);
  const grupo = useId();
  // Cambió en el servidor (se guardó, o la cambió otra persona): se muestra lo que quedó.
  if (base !== actual) {
    setBase(actual);
    setElegida(actual);
  }
  return (
    // Abierto mientras no decide nada solo: es lo primero que hay que elegir.
    <details className="rounded-lg border border-border bg-card" open={puede && actual === "apagado"}>
      <summary className="min-h-11 cursor-pointer px-4 py-2.5">
        Cuánto decide solo: <strong>{OPCIONES[actual].nombre}</strong>
      </summary>
      <div className="border-t border-border p-4">
        {puede && (
          <div role="radiogroup" aria-label="Cuánto decide solo el agente" className="mb-3 grid grid-cols-3 gap-2">
            {(Object.keys(OPCIONES) as Autonomia[]).map((a) => (
              <label
                key={a}
                className={cn(
                  "flex min-h-14 cursor-pointer items-center justify-center rounded-md border px-2 text-center font-semibold leading-tight transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2",
                  a === elegida ? "border-foreground bg-primary-soft text-primary-ink shadow-[inset_0_-2px_0_var(--color-foreground)]" : "border-border-strong bg-card hover:bg-muted",
                )}
              >
                <input type="radio" name={grupo} value={a} checked={a === elegida} onChange={() => setElegida(a)} className="sr-only" />
                {OPCIONES[a].nombre}
              </label>
            ))}
          </div>
        )}
        <p>{OPCIONES[elegida].detalle}</p>
        {elegida !== actual ? (
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => alGuardar(elegida)}>
              <Check aria-hidden /> Guardar cambio
            </Button>
            <Button variant="ghost" onClick={() => setElegida(actual)}>
              Volver
            </Button>
          </div>
        ) : (
          actual !== "apagado" && por && <p className="mt-1 text-sm text-muted-foreground">Lo decidió {por}.</p>
        )}
      </div>
    </details>
  );
}

function TituloEncargo({ e }: { e: Encargo }) {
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

function PorAprobar({ e, decidir }: { e: Encargo; decidir?: Decidir }) {
  const otros = e.candidatos.filter((c) => !c.elegido);
  return (
    <article className="borde-propuesta rounded-lg bg-card p-4">
      <p className="rotulo mb-2 flex items-center gap-1.5">
        <Sparkles className="size-3.5" aria-hidden /> Propuesta del agente
      </p>
      <TituloEncargo e={e} />
      <p className="mt-3">
        Propongo a <strong>{e.trabajador.nombre}</strong>. {e.motivo}
      </p>
      {otros.length > 0 && (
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
      )}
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

function PorCerrar({ e, decidir }: { e: Encargo; decidir?: Decidir }) {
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

function PorAvisar({ e, decidir }: { e: Encargo; decidir?: Decidir }) {
  return (
    <article className="rounded-lg border border-border bg-card p-4">
      <TituloEncargo e={e} />
      <p className="mt-3">
        No pude escribirle a <strong>{e.trabajador.nombre}</strong> por WhatsApp. {e.tipo === "proteger" ? "Pídele en persona que proteja la zona" : "Avísale en persona"}
        {decidir ? " y anota qué te dijo." : "."}
      </p>
      {decidir && (
        <div className="mt-3 flex flex-wrap gap-2">
          {(
            [
              ["acepta", "Va"],
              ["termino", "Terminó"],
              ["no_puede", "No puede"],
            ] as const
          ).map(([respuesta, nombre]) => (
            <Button key={respuesta} variant="secondary" onClick={() => decidir(e.id, { accion: "responder", respuesta })}>
              {nombre}
            </Button>
          ))}
        </div>
      )}
    </article>
  );
}

const ESTADO: Partial<Record<Encargo["estado"], string>> = { en_fila: "En fila", enviado: "Falta que responda", aceptado: "Lo está haciendo" };

const notaDe = (p: FilaDePersona) => [p.cuadrilla, !p.disponible && "no disponible", !p.con_celular && "sin celular"].filter(Boolean).join(" · ");

function Persona({ p, ahora, marcar, decidir }: { p: FilaDePersona; ahora: Date; marcar?: (id: string, presente: boolean) => void; decidir?: Decidir }) {
  return (
    <article className="rounded-lg border border-border bg-card">
      <header className="flex items-center justify-between gap-3 p-4">
        <div className="min-w-0">
          <h4 className="text-lg leading-tight">{p.trabajador.nombre}</h4>
          <p className="text-sm text-muted-foreground">{notaDe(p)}</p>
          <p className="dato mt-0.5 text-sm">{p.llego_en ? `Llegó ${cuandoLegible(p.llego_en, ahora).replace("Hoy ", "")}` : "No ha llegado"}</p>
        </div>
        {marcar && (
          <Button variant="ghost" onClick={() => marcar(p.trabajador.id, p.llego_en === null)}>
            {p.llego_en ? <LogOut aria-hidden /> : <LogIn aria-hidden />}
            {p.llego_en ? "Se fue" : "Llegó"}
          </Button>
        )}
      </header>
      {p.fila.length > 0 ? (
        <ol className="divide-y divide-border border-t border-border">
          {p.fila.map((e, i) => (
            <li key={e.id} className="flex items-center gap-3 px-4 py-2.5">
              <span className="dato w-4 shrink-0 text-center text-sm text-muted-foreground">{i + 1}</span>
              <SemaforoIcono prioridad={e.hallazgo.prioridad} />
              <div className="min-w-0 flex-1">
                <p className="leading-snug">
                  <span className="sr-only">{e.hallazgo.prioridad}: </span>
                  <span className="dato text-sm">{e.hallazgo.codigo}</span> {e.tipo === "proteger" ? `Proteger la zona: ${e.hallazgo.tipo.toLowerCase()}` : e.hallazgo.tipo}
                </p>
                <p className="text-sm text-muted-foreground">
                  {[ESTADO[e.estado], e.hallazgo.lugar, e.autonomo && "lo asignó el agente"].filter(Boolean).join(" · ")}
                </p>
              </div>
              {decidir && e.autonomo && e.tipo === "reparar" && (
                <Button variant="ghost" onClick={() => decidir(e.id, { accion: "deshacer" })} aria-label={`Deshacer la asignación de ${e.hallazgo.codigo}`}>
                  Deshacer
                </Button>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <p className="border-t border-border px-4 py-2.5 text-sm text-muted-foreground">Sin trabajos del agente.</p>
      )}
    </article>
  );
}

const ICONO: Record<ClasePaso, LucideIcon> = {
  llegada: LogIn,
  salida: LogOut,
  ubico: MapPin,
  eligio: UserCheck,
  pidio_ok: Sparkles,
  encargo: Send,
  orden: ListOrdered,
  recordo: BellRing,
  respuesta: MessageCircle,
  reasigno: Repeat,
  termino: Check,
  aviso: UserSearch,
};

function Pasos({ pasos, ahora }: { pasos: PasoAgente[]; ahora: Date }) {
  const [todos, setTodos] = useState(false);
  if (pasos.length === 0) return <p>Todavía nada. Aquí se ve cada paso del agente y por qué lo dio.</p>;
  const visibles = todos ? pasos : pasos.slice(0, PASOS_A_LA_VISTA);
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <ol className="flex flex-col gap-4">
        {visibles.map((p) => {
          const Icono = ICONO[p.clase];
          return (
            <li key={p.id} className="flex gap-3">
              <Icono className="mt-1 size-4 shrink-0" aria-hidden />
              <div className="min-w-0">
                <p className="leading-snug">{p.que}</p>
                {p.por_que && <p className="mt-0.5 text-sm text-muted-foreground">{p.por_que}</p>}
                <p className="dato mt-0.5 text-xs text-muted-foreground">{cuandoLegible(p.cuando, ahora)}</p>
              </div>
            </li>
          );
        })}
      </ol>
      {pasos.length > PASOS_A_LA_VISTA && (
        <Button variant="ghost" className="mt-3 w-full" onClick={() => setTodos(!todos)}>
          {todos ? "Ver menos" : `Ver los ${pasos.length} últimos`}
        </Button>
      )}
    </div>
  );
}

const ENTREGA: Partial<Record<MensajeAgente["estado"], string>> = { pendiente: "Por enviar", sin_whatsapp: "Sin WhatsApp: no le llegó", fallido: "No se pudo enviar" };

/** WhatsApp usa *negrita*: aquí se ve igual que en el celular. */
const conNegrita = (texto: string) => texto.split(/\*([^*\n]+)\*/).map((t, i) => (i % 2 ? <strong key={i}>{t}</strong> : t));

function Conversaciones({ mensajes, ahora }: { mensajes: MensajeAgente[]; ahora: Date }) {
  const grupos = conversaciones(mensajes);
  if (grupos.length === 0) return <p>Sin mensajes. Aquí queda lo que el agente conversa por WhatsApp con cada persona.</p>;
  return (
    <div className="divide-y divide-border rounded-lg border border-border bg-card">
      {grupos.map(({ con, mensajes: suyos }) => {
        const ultimo = suyos.at(-1)!;
        const falla = ENTREGA[ultimo.estado];
        return (
          <details key={con.id}>
            <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-3 px-4 py-2">
              <span className="min-w-0">
                <span className="block font-semibold">{con.nombre}</span>
                <span className="block truncate text-sm text-muted-foreground">{ultimo.texto.replace(/[*\n]+/g, " ")}</span>
              </span>
              {falla ? (
                <Badge variant="contorno">
                  <CircleAlert aria-hidden /> {falla.split(":")[0]}
                </Badge>
              ) : (
                <span className="dato shrink-0 text-xs text-muted-foreground">{cuandoLegible(ultimo.cuando, ahora)}</span>
              )}
            </summary>
            <ol className="flex flex-col gap-2 border-t border-border bg-muted p-3">
              {suyos.map((m) => (
                <li key={m.id} className={cn("max-w-[90%] rounded-lg border border-border px-3 py-2", m.direccion === "sale" ? "self-end bg-primary-soft text-primary-ink" : "self-start bg-card")}>
                  <p className="sr-only">{m.direccion === "sale" ? "Agente" : con.nombre}</p>
                  <p className="whitespace-pre-line break-words text-sm">{conNegrita(m.texto)}</p>
                  <p className="dato mt-1 text-xs text-muted-foreground">{[cuandoLegible(m.cuando, ahora), ENTREGA[m.estado]].filter(Boolean).join(" · ")}</p>
                </li>
              ))}
            </ol>
          </details>
        );
      })}
    </div>
  );
}
