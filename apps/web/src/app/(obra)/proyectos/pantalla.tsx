"use client";

import { Badge, Button, buttonVariants, Card, Field, Input, PRIORIDAD, ORDEN_PRIORIDAD, SemaforoIcono, Textarea, cn } from "@trenoma/ui";
import { Building2, FileUp, MapPin, Plus } from "lucide-react";
import Link from "next/link";
import { useRef, useState, useTransition, type FormEvent } from "react";
import type { Cartera, ConstruccionVista, ProyectoVista } from "@/lib/proyectos/servidor";
import { entrar, nuevaConstruccion, nuevoProyecto, type Resultado } from "./acciones";

interface Props {
  cartera: Cartera;
  actualId: string | null;
  puedeGestionar: boolean;
  /** 3.23: puede subir planos CAD y pasarlos al plano (jefa de obra y oficina técnica). */
  puedeCad?: boolean;
  ejemplo: boolean;
}

const campos = (e: FormEvent<HTMLFormElement>) => Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;

function Aviso({ resultado }: { resultado: Resultado | null }) {
  return (
    <p role="status" aria-live="polite" className={cn("text-sm", !resultado && "sr-only", resultado?.ok ? "text-foreground" : "text-destructive")}>
      {resultado?.mensaje ?? ""}
    </p>
  );
}

export function PantallaProyectos({ cartera, actualId, puedeGestionar, puedeCad = false, ejemplo }: Props) {
  const { proyectos, sueltas, error } = cartera;
  const total = proyectos.reduce((n, p) => n + p.construcciones.length, 0) + sueltas.length;
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-8 md:px-8">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl">Proyectos</h1>
        <p className="text-muted-foreground">
          {proyectos.length === 1 ? "1 proyecto" : `${proyectos.length} proyectos`} ·{" "}
          {total === 1 ? "1 construcción" : `${total} construcciones`}. Elige con cuál trabajar: reportes, aprobación, plano y registro
          usan esa.
        </p>
        {ejemplo && (
          <p className="text-sm text-muted-foreground">
            Datos de ejemplo: solo Edificio Los Aromos tiene plano y hallazgos. Lo que crees se borra al reiniciar el servidor.
          </p>
        )}
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
      </header>

      {puedeGestionar && <NuevoProyecto />}

      {proyectos.length === 0 && !error ? (
        <p className="rounded-lg border border-dashed border-border-strong p-8 text-center text-muted-foreground">
          {puedeGestionar ? "Todavía no hay proyectos. Crea el primero arriba." : "Tu empresa todavía no tiene proyectos."}
        </p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {proyectos.map((p) => (
            <TarjetaProyecto key={p.id} proyecto={p} actualId={actualId} puedeGestionar={puedeGestionar} puedeCad={puedeCad} />
          ))}
        </div>
      )}

      {sueltas.length > 0 && (
        <section aria-labelledby="sueltas" className="flex flex-col gap-3">
          <h2 id="sueltas" className="text-lg">
            Sin proyecto
          </h2>
          <Card className="divide-y divide-border">
            {sueltas.map((o) => (
              <FilaConstruccion key={o.id} obra={o} actual={o.id === actualId} puedeCad={puedeCad} />
            ))}
          </Card>
        </section>
      )}
    </div>
  );
}

function NuevoProyecto() {
  const [abierto, setAbierto] = useState(false);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [guardando, iniciar] = useTransition();
  const form = useRef<HTMLFormElement>(null);

  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const datos = campos(e);
    iniciar(async () => {
      const r = await nuevoProyecto(datos);
      setResultado(r);
      if (r.ok) {
        form.current?.reset();
        setAbierto(false);
      }
    });
  }

  return (
    <section aria-label="Nuevo proyecto" className="flex flex-col gap-3">
      {!abierto ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => setAbierto(true)}>
            <Plus aria-hidden /> Nuevo proyecto
          </Button>
          <Aviso resultado={resultado} />
        </div>
      ) : (
        <Card className="p-5">
          <form ref={form} onSubmit={enviar} className="grid gap-4 md:grid-cols-2">
            <Field label="Nombre del proyecto">
              {(p) => <Input {...p} name="nombre" required maxLength={80} placeholder="Condominio Los Aromos" autoFocus />}
            </Field>
            <Field label="Ubicación" ayuda="Opcional">
              {(p) => <Input {...p} name="ubicacion" maxLength={80} placeholder="Ñuñoa, Santiago" />}
            </Field>
            <Field label="Descripción" ayuda="Opcional" className="md:col-span-2">
              {(p) => <Textarea {...p} name="descripcion" maxLength={240} placeholder="Dos edificios de departamentos con subterráneo común" />}
            </Field>
            <div className="flex flex-wrap items-center gap-3 md:col-span-2">
              <Button type="submit" disabled={guardando}>
                {guardando ? "Creando…" : "Crear proyecto"}
              </Button>
              <Button variant="ghost" onClick={() => setAbierto(false)} disabled={guardando}>
                Cancelar
              </Button>
              <Aviso resultado={resultado} />
            </div>
          </form>
        </Card>
      )}
    </section>
  );
}

function TarjetaProyecto({ proyecto: p, actualId, puedeGestionar, puedeCad }: { proyecto: ProyectoVista; actualId: string | null; puedeGestionar: boolean; puedeCad: boolean }) {
  const abiertos = p.construcciones.reduce((n, o) => n + o.abiertos.rojo + o.abiertos.amarillo + o.abiertos.verde, 0);
  return (
    <Card className="flex flex-col">
      <div className="flex flex-col gap-1.5 border-b border-border p-5">
        <div className="flex items-start gap-3">
          <h2 className="min-w-0 flex-1 text-xl">{p.nombre}</h2>
          <Badge variant="contorno" className="dato shrink-0">
            {p.construcciones.length === 1 ? "1 construcción" : `${p.construcciones.length} construcciones`}
          </Badge>
        </div>
        {p.ubicacion && (
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <MapPin aria-hidden className="size-4" /> {p.ubicacion}
          </p>
        )}
        {p.descripcion && <p className="text-sm text-muted-foreground">{p.descripcion}</p>}
        <p className="text-sm text-muted-foreground">{abiertos === 1 ? "1 hallazgo abierto" : `${abiertos} hallazgos abiertos`}</p>
      </div>
      {p.construcciones.length === 0 ? (
        <p className="p-5 text-sm text-muted-foreground">Sin construcciones todavía.</p>
      ) : (
        <ul className="divide-y divide-border">
          {p.construcciones.map((o) => (
            <li key={o.id}>
              <FilaConstruccion obra={o} actual={o.id === actualId} puedeCad={puedeCad} />
            </li>
          ))}
        </ul>
      )}
      {puedeGestionar && <NuevaConstruccion proyectoId={p.id} proyecto={p.nombre} />}
    </Card>
  );
}

function FilaConstruccion({ obra: o, actual, puedeCad = false }: { obra: ConstruccionVista; actual: boolean; puedeCad?: boolean }) {
  const colores = ORDEN_PRIORIDAD.filter((c) => o.abiertos[c] > 0);
  return (
    <div className={cn("flex flex-wrap items-center gap-3 px-5 py-3", actual && "bg-primary-soft shadow-[inset_3px_0_0_var(--color-foreground)]")}>
      <Building2 aria-hidden className="size-5 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 font-semibold">
          <span className="truncate">{o.nombre}</span>
          {actual && <Badge variant="marca">En uso</Badge>}
        </p>
        <p className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          {colores.length === 0
            ? "Sin hallazgos abiertos"
            : colores.map((c) => (
                <span key={c} className="inline-flex items-center gap-1.5">
                  <SemaforoIcono prioridad={c} className="size-3.5" />
                  <span>
                    {o.abiertos[c]} {PRIORIDAD[c].etiqueta.toLowerCase()}
                  </span>
                </span>
              ))}
        </p>
      </div>
      <div className="flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto">
        {puedeCad && (
          <Link
            href={`/plano/cad/pasar?obra=${encodeURIComponent(o.id)}`}
            className={buttonVariants({ variant: "ghost", size: "sm" })}
            aria-label={`Añadir plano CAD a ${o.nombre}`}
          >
            <FileUp aria-hidden /> Añadir plano CAD
          </Link>
        )}
        <form action={entrar.bind(null, o.id)}>
          <Button type="submit" variant={actual ? "ghost" : "secondary"} size="sm">
            {actual ? "Seguir aquí" : "Entrar"}
          </Button>
        </form>
      </div>
    </div>
  );
}

function NuevaConstruccion({ proyectoId, proyecto }: { proyectoId: string; proyecto: string }) {
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [guardando, iniciar] = useTransition();
  const form = useRef<HTMLFormElement>(null);

  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const { nombre } = campos(e);
    iniciar(async () => {
      const r = await nuevaConstruccion({ proyecto_id: proyectoId, nombre });
      setResultado(r);
      if (r.ok) form.current?.reset();
    });
  }

  return (
    <form ref={form} onSubmit={enviar} className="mt-auto flex flex-col gap-2 border-t border-border p-5">
      <label htmlFor={`nueva-${proyectoId}`} className="text-sm font-semibold">
        Agregar construcción<span className="sr-only"> en {proyecto}</span>
      </label>
      <div className="flex gap-2">

        <Input id={`nueva-${proyectoId}`} name="nombre" required maxLength={80} placeholder="Ej. Torre C" className="min-w-0 flex-1" />
        <Button type="submit" variant="secondary" disabled={guardando}>
          <Plus aria-hidden /> {guardando ? "Agregando…" : "Agregar"}
        </Button>
      </div>
      <Aviso resultado={resultado} />
    </form>
  );
}
