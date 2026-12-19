"use client";

import { Rol } from "@trenoma/contracts";
import { Badge, Button, Card, cn, Field, Input, ROL } from "@trenoma/ui";
import { Check, Copy, UserPlus } from "lucide-react";
import { useState, useTransition } from "react";
import { PUEDE, type Pendiente, type Persona } from "@/lib/cuentas/reglas";
import type { Equipo } from "@/lib/cuentas/servidor";
import { anular, guardarAcceso, invitar, type Resultado } from "./acciones";

const SIN_RED: Resultado = { ok: false, mensaje: "No se pudo guardar. Revisa la señal y vuelve a intentar." };

/** Llama a una acción y deja su resultado a la vista. */
function useAccion() {
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [ocupado, iniciar] = useTransition();
  const correr = (accion: () => Promise<Resultado>, despues?: (r: Resultado) => void) =>
    iniciar(async () => {
      const r = await accion().catch(() => SIN_RED);
      setResultado(r);
      despues?.(r);
    });
  return { resultado, ocupado, correr };
}

function Aviso({ resultado }: { resultado: Resultado | null }) {
  return (
    <p role="status" className={cn("mt-2 text-sm empty:hidden", resultado?.ok === false && "text-destructive")}>
      {resultado?.mensaje}
    </p>
  );
}

function ElegirRol({ valor, alCambiar, disabled }: { valor: Rol; alCambiar: (r: Rol) => void; disabled?: boolean }) {
  return (
    <Field label="Rol" ayuda={PUEDE[valor]}>
      {(p) => (
        <select
          {...p}
          value={valor}
          onChange={(e) => alCambiar(Rol.parse(e.target.value))}
          disabled={disabled}
          className="h-11 w-full rounded-md border border-input bg-card px-3 text-base text-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/20 disabled:opacity-50"
        >
          {Rol.options.map((r) => (
            <option key={r} value={r}>
              {ROL[r]}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

function Administra({ valor, alCambiar, disabled }: { valor: boolean; alCambiar: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="flex min-h-11 items-start gap-3">
      <input
        type="checkbox"
        checked={valor}
        onChange={(e) => alCambiar(e.target.checked)}
        disabled={disabled}
        className="mt-1 size-5 shrink-0 accent-primary"
      />
      <span>
        Administra las cuentas
        <span className="block text-sm text-muted-foreground">Invita, cambia roles y quita accesos.</span>
      </span>
    </label>
  );
}

export function PantallaEquipo({ personas, pendientes, error, yo, ejemplo }: Equipo & { yo: string; ejemplo: boolean }) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-4 md:py-6">
      <header>
        <h1 className="text-3xl">Equipo</h1>
        <p className="mt-1">Invita a tu gente y decide qué puede hacer cada persona.</p>
        {ejemplo && <p className="mt-1 text-sm text-muted-foreground">Datos de ejemplo. Lo que cambies se borra al reiniciar el servidor.</p>}
        {error && (
          <p role="alert" className="mt-2 text-destructive">
            {error}
          </p>
        )}
      </header>
      <Invitar ejemplo={ejemplo} />
      {pendientes.length > 0 && (
        <section aria-labelledby="pendientes" className="flex flex-col gap-2">
          <h2 id="pendientes" className="text-xl">
            Invitaciones sin usar
          </h2>
          <Card className="divide-y divide-border">
            {pendientes.map((p) => (
              <FilaPendiente key={p.id} invitacion={p} />
            ))}
          </Card>
        </section>
      )}
      {personas.length > 0 && (
        <section aria-labelledby="personas" className="flex flex-col gap-2">
          <h2 id="personas" className="text-xl">
            {personas.length === 1 ? "1 persona" : `${personas.length} personas`}
          </h2>
          <Card className="divide-y divide-border">
            {personas.map((p) => (
              <FilaPersona key={p.id} persona={p} propia={p.id === yo} />
            ))}
          </Card>
        </section>
      )}
    </div>
  );
}

function Invitar({ ejemplo }: { ejemplo: boolean }) {
  const [para, setPara] = useState("");
  const [rol, setRol] = useState<Rol>("capataz");
  const [administra, setAdministra] = useState(false);
  const [enlace, setEnlace] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const { resultado, ocupado, correr } = useAccion();

  return (
    <Card className="p-4">
      <h2 className="text-xl">Invitar</h2>
      <form
        className="mt-3 flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          setEnlace(null);
          setCopiado(false);
          correr(
            () => invitar({ para, rol, administra }),
            (r) => {
              if (!r.ok || !r.codigo) return;
              setEnlace(`${location.origin}/crear-cuenta?invitacion=${r.codigo}`);
              setPara("");
              setAdministra(false);
            },
          );
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Para quién" ayuda="Para que reconozcas la invitación.">
            {(p) => (
              <Input {...p} value={para} onChange={(e) => setPara(e.target.value)} required minLength={2} maxLength={80} placeholder="Pedro, torre A" />
            )}
          </Field>
          <ElegirRol valor={rol} alCambiar={setRol} disabled={ocupado} />
        </div>
        <Administra valor={administra} alCambiar={setAdministra} disabled={ocupado} />
        <Button type="submit" disabled={ocupado} className="self-start">
          <UserPlus aria-hidden /> {ocupado ? "Creando…" : "Crear enlace"}
        </Button>
        <Aviso resultado={resultado} />
      </form>
      {enlace && (
        <div className="mt-3 flex flex-col gap-3 rounded-md border border-border bg-muted/50 p-3">
          <p className="dato text-sm break-all">{enlace}</p>
          <p className="text-sm">
            Cópialo ahora: no se vuelve a mostrar. Sirve para una persona y vence en 7 días. Cualquiera que lo tenga puede usarlo, así que
            envíalo solo a esa persona.
            {ejemplo && " En el modo de ejemplo el enlace no crea cuentas."}
          </p>
          <Button
            variant="secondary"
            className="self-start"
            onClick={() =>
              navigator.clipboard.writeText(enlace).then(
                () => setCopiado(true),
                () => setCopiado(false),
              )
            }
          >
            {copiado ? <Check aria-hidden /> : <Copy aria-hidden />} {copiado ? "Copiado" : "Copiar enlace"}
          </Button>
        </div>
      )}
    </Card>
  );
}

function FilaPendiente({ invitacion: i }: { invitacion: Pendiente }) {
  const { resultado, ocupado, correr } = useAccion();
  const vence = new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "short", timeZone: "America/Santiago" }).format(new Date(i.vence_en));
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 p-4">
      <div className="min-w-0 flex-1">
        <p className="font-semibold break-words">{i.para}</p>
        <p className="text-sm text-muted-foreground">
          {ROL[i.rol]}
          {i.administra && " · administra"} · vence el {vence}
        </p>
        <Aviso resultado={resultado} />
      </div>
      <Button variant="secondary" disabled={ocupado} aria-label={`Anular invitación de ${i.para}`} onClick={() => correr(() => anular(i.id))}>
        Anular
      </Button>
    </div>
  );
}

function FilaPersona({ persona: p, propia }: { persona: Persona; propia: boolean }) {
  const [abierta, setAbierta] = useState(false);
  const [rol, setRol] = useState(p.rol);
  const [administra, setAdministra] = useState(p.administra);
  const [quitando, setQuitando] = useState(false);
  const { resultado, ocupado, correr } = useAccion();

  const guardar = (cambios: Partial<Pick<Persona, "rol" | "administra" | "activo">>) =>
    correr(
      () => guardarAcceso({ id: p.id, rol: p.rol, administra: p.administra, activo: p.activo, ...cambios }),
      (r) => {
        setQuitando(false);
        if (r.ok) setAbierta(false);
      },
    );
  const abrir = () => {
    setRol(p.rol);
    setAdministra(p.administra);
    setQuitando(false);
    setAbierta(!abierta);
  };

  return (
    <div className="p-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 font-semibold">
            {p.nombre}
            {propia && <Badge>Tú</Badge>}
            {p.administra && <Badge variant="contorno">Administra</Badge>}
            {!p.activo && <Badge variant="contorno">Sin acceso</Badge>}
          </p>
          <p className="text-sm break-words text-muted-foreground">
            {ROL[p.rol]} · {p.email}
          </p>
        </div>
        {p.activo ? (
          <Button variant="secondary" onClick={abrir} aria-expanded={abierta} aria-label={`${abierta ? "Cancelar" : "Cambiar"} acceso de ${p.nombre}`}>
            {abierta ? "Cancelar" : "Cambiar"}
          </Button>
        ) : (
          <Button variant="secondary" disabled={ocupado} onClick={() => guardar({ activo: true })}>
            Devolver acceso
          </Button>
        )}
      </div>
      {abierta && (
        <div className="mt-4 flex flex-col gap-4">
          <ElegirRol valor={rol} alCambiar={setRol} disabled={ocupado} />
          <Administra valor={administra} alCambiar={setAdministra} disabled={ocupado} />
          {quitando ? (
            <div className="flex flex-col gap-2">
              <p className="text-sm">
                ¿Quitarle el acceso a {propia ? "tu propia cuenta" : p.nombre}? Deja de ver la obra de inmediato. Lo que hizo queda en el registro.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button variant="destructive" disabled={ocupado} onClick={() => guardar({ activo: false })}>
                  {ocupado ? "Quitando…" : "Quitar acceso"}
                </Button>
                <Button variant="secondary" disabled={ocupado} onClick={() => setQuitando(false)}>
                  Volver
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                disabled={ocupado || (rol === p.rol && administra === p.administra)}
                onClick={() => guardar({ rol, administra })}
              >
                {ocupado ? "Guardando…" : "Guardar"}
              </Button>
              <Button variant="ghost" disabled={ocupado} onClick={() => setQuitando(true)}>
                Quitar acceso
              </Button>
            </div>
          )}
        </div>
      )}
      <Aviso resultado={resultado} />
    </div>
  );
}
