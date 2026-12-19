"use client";

import { Especialidad } from "@trenoma/contracts";
import { Badge, Button, buttonVariants, Card, cn, Field, Input, ROL } from "@trenoma/ui";
import { FileText, HardHat, IdCard, Pencil, Plus, Search, UserPlus, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import type { ObraSesion } from "@/lib/obra";
import {
  asistenciaLegible,
  cuantosEnObra,
  ESPECIALIDAD,
  filtrarEquipo,
  filtrarPlantilla,
  type CuadrillaVista,
  type EquipoPlantilla,
  type PersonaEquipo,
  type Plantilla,
  type TrabajadorFila,
} from "@/lib/plantilla/reglas";
import {
  guardarCuadrilla,
  guardarTrabajador,
  nuevaCuadrilla,
  nuevoTrabajador,
  quitarCuadrilla,
  quitarTrabajador,
  type Resultado,
} from "./acciones";
import { CredencialTrabajador } from "./credencial";

const SIN_RED: Resultado = { ok: false, mensaje: "No se pudo guardar. Revisa la señal y vuelve a intentar." };

const SELECT =
  "h-11 w-full rounded-md border border-input bg-card px-3 text-base text-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/20 disabled:opacity-50";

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
    <p role="status" className={cn("text-sm empty:hidden", resultado?.ok === false && "text-destructive")}>
      {resultado?.mensaje}
    </p>
  );
}

/** Las llegadas se marcan desde la app y por WhatsApp: con la pantalla a la vista se traen solas. */
const REFRESCO_MS = 10_000;

const cuenta = (n: number, uno: string, varios: string) => (n === 1 ? `1 ${uno}` : `${n} ${varios}`);

interface Props {
  plantilla: Plantilla;
  /** Quienes tienen cuenta en la empresa. */
  equipo: EquipoPlantilla;
  /** Puede abrir /equipo, donde se invita y se cambian los roles. */
  administra: boolean;
  obra: ObraSesion;
  puedeEditar: boolean;
  ejemplo: boolean;
}

export function PantallaPlantilla({ plantilla, equipo, administra, obra, puedeEditar, ejemplo }: Props) {
  const router = useRouter();
  useEffect(() => {
    const reloj = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, REFRESCO_MS);
    return () => clearInterval(reloj);
  }, [router]);
  const [texto, setTexto] = useState("");
  const [soloDisponibles, setSoloDisponibles] = useState(false);
  const visibles = useMemo(() => filtrarPlantilla(plantilla, texto, soloDisponibles), [plantilla, texto, soloDisponibles]);
  const delEquipo = useMemo(() => filtrarEquipo(equipo.personas, texto, soloDisponibles, ROL), [equipo, texto, soloDisponibles]);
  const { cuadrillas, total, disponibles, error } = plantilla;
  const enObra = cuantosEnObra(plantilla);
  const filtrando = texto.trim() !== "" || soloDisponibles;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-2xl">Plantilla de {obra.nombre}</h2>
        <p>
          {cuenta(total, "trabajador", "trabajadores")} · {cuenta(disponibles, "disponible", "disponibles")} · {enObra} en la obra ahora ·{" "}
          {cuenta(cuadrillas.length, "cuadrilla", "cuadrillas")} · {cuenta(equipo.personas.length, "persona en el equipo", "personas en el equipo")}. El agente
          propone solo a trabajadores disponibles.
        </p>
        {!puedeEditar && <p className="text-sm text-muted-foreground">La plantilla la cambian la jefa de obra u oficina técnica.</p>}
        {ejemplo && <p className="text-sm text-muted-foreground">Datos de ejemplo. Lo que cambies se borra al reiniciar el servidor.</p>}
        {[error, equipo.error].filter(Boolean).map((e) => (
          <p key={e} role="alert" className="text-destructive">
            {e}
          </p>
        ))}
      </div>

      {puedeEditar && (
        <div className="grid gap-4 md:grid-cols-2">
          <NuevoTrabajador obraId={obra.id} cuadrillas={cuadrillas} />
          <NuevaCuadrilla obraId={obra.id} />
        </div>
      )}

      {total + equipo.personas.length > 0 && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <Field label="Buscar" className="flex-1">
            {(p) => (
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input {...p} type="search" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Nombre, cuadrilla o rol" className="pl-10" />
              </div>
            )}
          </Field>
          <label className="flex min-h-11 items-center gap-3">
            <input type="checkbox" checked={soloDisponibles} onChange={(e) => setSoloDisponibles(e.target.checked)} className="size-5 accent-primary" />
            Solo disponibles
          </label>
        </div>
      )}

      {delEquipo.length > 0 && <TarjetaEquipo personas={delEquipo} administra={administra} />}

      {cuadrillas.length === 0 && !error ? (
        <p className="rounded-lg border border-dashed border-border-strong p-8 text-center text-muted-foreground">
          {puedeEditar
            ? "Esta construcción todavía no tiene cuadrillas. Crea la primera arriba y después agrega a su gente."
            : "Esta construcción todavía no tiene cuadrillas."}
        </p>
      ) : visibles.length === 0 && delEquipo.length === 0 && filtrando ? (
        <p className="rounded-lg border border-dashed border-border-strong p-8 text-center text-muted-foreground">Nadie calza con la búsqueda.</p>
      ) : (
        <div className="flex flex-col gap-4">
          {visibles.map((c) => (
            <TarjetaCuadrilla key={c.id} cuadrilla={c} cuadrillas={cuadrillas} obraId={obra.id} puedeEditar={puedeEditar} />
          ))}
        </div>
      )}
    </div>
  );
}

/** Quienes tienen cuenta en la empresa, con su rol. Se invitan y se cambian en /equipo. */
function TarjetaEquipo({ personas, administra }: { personas: PersonaEquipo[]; administra: boolean }) {
  return (
    <section aria-labelledby="equipo-empresa">
      <Card className="divide-y divide-border">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 p-4">
          <h3 id="equipo-empresa" className="text-lg">
            Equipo de la empresa
          </h3>
          <span className="text-sm text-muted-foreground">
            {cuenta(personas.length, "persona con cuenta", "personas con cuenta")}. No están en una cuadrilla: el agente no les asigna trabajo.
          </span>
          {administra && (
            <Link href="/equipo" className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "ml-auto")}>
              <Users aria-hidden />
              Administrar equipo
            </Link>
          )}
        </div>
        <ul className="divide-y divide-border">
          {personas.map((p) => (
            <li key={p.id} className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2">
              <span className="text-base font-semibold">{p.nombre}</span>
              <Badge variant="contorno">{ROL[p.rol]}</Badge>
            </li>
          ))}
        </ul>
      </Card>
    </section>
  );
}

function ElegirEspecialidad({ valor, alCambiar }: { valor: Especialidad; alCambiar: (e: Especialidad) => void }) {
  return (
    <Field label="Especialidad">
      {(p) => (
        <select {...p} value={valor} onChange={(e) => alCambiar(Especialidad.parse(e.target.value))} className={SELECT}>
          {Especialidad.options.map((e) => (
            <option key={e} value={e}>
              {ESPECIALIDAD[e]}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

function ElegirCuadrilla({ valor, alCambiar, cuadrillas }: { valor: string; alCambiar: (id: string) => void; cuadrillas: CuadrillaVista[] }) {
  return (
    <Field label="Cuadrilla">
      {(p) => (
        <select {...p} value={valor} onChange={(e) => alCambiar(e.target.value)} className={SELECT} required>
          {cuadrillas.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre} · {ESPECIALIDAD[c.especialidad]}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

function Disponible({ valor, alCambiar }: { valor: boolean; alCambiar: (v: boolean) => void }) {
  return (
    <label className="flex min-h-11 items-start gap-3">
      <input type="checkbox" checked={valor} onChange={(e) => alCambiar(e.target.checked)} className="mt-1 size-5 shrink-0 accent-primary" />
      <span>
        Disponible
        <span className="block text-sm text-muted-foreground">Si está con licencia, de vacaciones o ya no viene, desmárcalo.</span>
      </span>
    </label>
  );
}

interface Ficha {
  rut: string;
  cargo: string;
  telefono: string;
  fecha_ingreso: string;
}

const FICHA_VACIA: Ficha = { rut: "", cargo: "", telefono: "", fecha_ingreso: "" };
const fichaDe = (t: TrabajadorFila): Ficha => ({ rut: t.rut ?? "", cargo: t.cargo ?? "", telefono: t.telefono ?? "", fecha_ingreso: t.fecha_ingreso ?? "" });

/** RUT, cargo, teléfono y fecha de ingreso. Todo opcional. */
function CamposFicha({ ficha, alCambiar }: { ficha: Ficha; alCambiar: (f: Ficha) => void }) {
  const campo = (k: keyof Ficha) => ({ value: ficha[k], onChange: (e: { target: { value: string } }) => alCambiar({ ...ficha, [k]: e.target.value }) });
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="RUT" ayuda="Opcional. Con o sin puntos.">
        {(p) => <Input {...p} {...campo("rut")} inputMode="text" autoComplete="off" placeholder="12.345.678-5" maxLength={12} />}
      </Field>
      <Field label="Cargo" ayuda="Opcional.">
        {(p) => <Input {...p} {...campo("cargo")} placeholder="Ej.: Maestro eléctrico" maxLength={80} />}
      </Field>
      <Field label="Celular" ayuda="Opcional.">
        {(p) => <Input {...p} {...campo("telefono")} type="tel" inputMode="tel" placeholder="+56 9 1234 5678" maxLength={20} />}
      </Field>
      <Field label="Fecha de ingreso" ayuda="Opcional.">
        {(p) => <Input {...p} {...campo("fecha_ingreso")} type="date" />}
      </Field>
    </div>
  );
}

function NuevoTrabajador({ obraId, cuadrillas }: { obraId: string; cuadrillas: CuadrillaVista[] }) {
  const [nombre, setNombre] = useState("");
  const [cuadrilla, setCuadrilla] = useState(cuadrillas[0]?.id ?? "");
  const [disponible, setDisponible] = useState(true);
  const [ficha, setFicha] = useState<Ficha>(FICHA_VACIA);
  const { resultado, ocupado, correr } = useAccion();
  const elegida = cuadrillas.some((c) => c.id === cuadrilla) ? cuadrilla : (cuadrillas[0]?.id ?? "");

  return (
    <Card className="p-4">
      <h3 className="text-xl">Agregar trabajador</h3>
      {cuadrillas.length === 0 ? (
        <p className="mt-2 text-muted-foreground">Primero crea una cuadrilla: cada trabajador va en una.</p>
      ) : (
        <form
          className="mt-3 flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            correr(
              () => nuevoTrabajador(obraId, { nombre, cuadrilla_id: elegida, disponible, ...ficha }),
              (r) => r.ok && (setNombre(""), setDisponible(true), setFicha(FICHA_VACIA)),
            );
          }}
        >
          <Field label="Nombre">
            {(p) => <Input {...p} value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej.: J. Reyes" maxLength={80} required />}
          </Field>
          <ElegirCuadrilla valor={elegida} alCambiar={setCuadrilla} cuadrillas={cuadrillas} />
          <CamposFicha ficha={ficha} alCambiar={setFicha} />
          <Disponible valor={disponible} alCambiar={setDisponible} />
          <Button type="submit" disabled={ocupado}>
            <UserPlus aria-hidden />
            Agregar trabajador
          </Button>
          <Aviso resultado={resultado} />
        </form>
      )}
    </Card>
  );
}

function NuevaCuadrilla({ obraId }: { obraId: string }) {
  const [nombre, setNombre] = useState("");
  const [especialidad, setEspecialidad] = useState<Especialidad>("obra_gruesa");
  const { resultado, ocupado, correr } = useAccion();

  return (
    <Card className="p-4">
      <h3 className="text-xl">Nueva cuadrilla</h3>
      <form
        className="mt-3 flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          correr(() => nuevaCuadrilla(obraId, { nombre, especialidad }), (r) => r.ok && setNombre(""));
        }}
      >
        <Field label="Nombre" ayuda="El agente la propone para los hallazgos de su especialidad.">
          {(p) => <Input {...p} value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej.: Cuadrilla Sanitaria 2" maxLength={80} required />}
        </Field>
        <ElegirEspecialidad valor={especialidad} alCambiar={setEspecialidad} />
        <Button type="submit" variant="secondary" disabled={ocupado}>
          <Plus aria-hidden />
          Crear cuadrilla
        </Button>
        <Aviso resultado={resultado} />
      </form>
    </Card>
  );
}

interface TarjetaProps {
  cuadrilla: CuadrillaVista;
  cuadrillas: CuadrillaVista[];
  obraId: string;
  puedeEditar: boolean;
}

function TarjetaCuadrilla({ cuadrilla, cuadrillas, obraId, puedeEditar }: TarjetaProps) {
  const [editando, setEditando] = useState(false);
  const libres = cuadrilla.trabajadores.filter((t) => t.disponible).length;
  const titulo = `cua-${cuadrilla.id}`;
  return (
    <section aria-labelledby={titulo}>
      <Card className="divide-y divide-border">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 p-4">
          <h3 id={titulo} className="text-lg">
            {cuadrilla.nombre}
          </h3>
          <Badge variant="contorno">{ESPECIALIDAD[cuadrilla.especialidad]}</Badge>
          <span className="text-sm text-muted-foreground">
            {cuenta(cuadrilla.trabajadores.length, "persona", "personas")} · {cuenta(libres, "disponible", "disponibles")}
          </span>
          {puedeEditar && !editando && (
            <Button variant="ghost" size="sm" className="ml-auto" onClick={() => setEditando(true)} aria-label={`Editar ${cuadrilla.nombre}`}>
              <Pencil aria-hidden />
              Editar
            </Button>
          )}
        </div>
        {editando && <EditarCuadrilla cuadrilla={cuadrilla} obraId={obraId} alTerminar={() => setEditando(false)} />}
        {cuadrilla.trabajadores.length === 0 ? (
          <p className="p-4 text-muted-foreground">Sin trabajadores.</p>
        ) : (
          <ul className="divide-y divide-border">
            {cuadrilla.trabajadores.map((t) => (
              <FilaTrabajador key={t.id} trabajador={t} cuadrillas={cuadrillas} obraId={obraId} puedeEditar={puedeEditar} />
            ))}
          </ul>
        )}
      </Card>
    </section>
  );
}

function EditarCuadrilla({ cuadrilla, obraId, alTerminar }: { cuadrilla: CuadrillaVista; obraId: string; alTerminar: () => void }) {
  const [nombre, setNombre] = useState(cuadrilla.nombre);
  const [especialidad, setEspecialidad] = useState(cuadrilla.especialidad);
  const { resultado, ocupado, correr } = useAccion();
  return (
    <form
      className="flex flex-col gap-4 bg-muted p-4"
      onSubmit={(e) => {
        e.preventDefault();
        correr(() => guardarCuadrilla(obraId, cuadrilla.id, { nombre, especialidad }), (r) => r.ok && alTerminar());
      }}
    >
      <Field label="Nombre de la cuadrilla">
        {(p) => <Input {...p} value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={80} required />}
      </Field>
      <ElegirEspecialidad valor={especialidad} alCambiar={setEspecialidad} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="secondary" disabled={ocupado}>
          Guardar
        </Button>
        <Button type="button" variant="ghost" onClick={alTerminar} disabled={ocupado}>
          Cancelar
        </Button>
        {cuadrilla.trabajadores.length === 0 && (
          <Button
            type="button"
            variant="destructive"
            className="ml-auto"
            disabled={ocupado}
            onClick={() => confirm(`¿Borrar ${cuadrilla.nombre}?`) && correr(() => quitarCuadrilla(obraId, cuadrilla.id))}
          >
            Borrar cuadrilla
          </Button>
        )}
      </div>
      <Aviso resultado={resultado} />
    </form>
  );
}

interface FilaProps {
  trabajador: TrabajadorFila;
  cuadrillas: CuadrillaVista[];
  obraId: string;
  puedeEditar: boolean;
}

const fechaCorta = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("es-CL", { day: "numeric", month: "short", year: "numeric" });

function FilaTrabajador({ trabajador, cuadrillas, obraId, puedeEditar }: FilaProps) {
  const [abierto, setAbierto] = useState<"editar" | "credencial" | null>(null);
  const datos = [
    trabajador.cargo,
    trabajador.rut && `RUT ${trabajador.rut}`,
    trabajador.telefono,
    trabajador.fecha_ingreso && `Desde ${fechaCorta(trabajador.fecha_ingreso)}`,
  ].filter(Boolean) as string[];
  return (
    <li className="flex flex-col">
      <div className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2">
        <span className="flex min-w-0 flex-col">
          <span className="text-base font-semibold">{trabajador.nombre}</span>
          {datos.length > 0 && <span className="text-sm text-muted-foreground">{datos.join(" · ")}</span>}
          {trabajador.hoy && (
            <span className="flex items-center gap-1.5 text-sm">
              {!trabajador.hoy.salida && <HardHat className="size-4 shrink-0" aria-hidden />}
              {asistenciaLegible(trabajador.hoy)}
            </span>
          )}
        </span>
        <Badge variant={trabajador.disponible ? "marca" : "contorno"}>{trabajador.disponible ? "Disponible" : "No disponible"}</Badge>
        <span className="ml-auto flex flex-wrap gap-1">
          <Link
            href={`/db?carpeta=trabajadores/${encodeURIComponent(trabajador.id)}`}
            className={buttonVariants({ variant: "ghost", size: "sm" })}
            aria-label={`Documentos de ${trabajador.nombre}`}
          >
            <FileText aria-hidden />
            Documentos
          </Link>
          {puedeEditar && abierto !== "credencial" && (
            <Button variant="ghost" size="sm" onClick={() => setAbierto("credencial")} aria-label={`Credencial de ${trabajador.nombre}`}>
              <IdCard aria-hidden />
              Credencial
            </Button>
          )}
          {puedeEditar && abierto !== "editar" && (
            <Button variant="ghost" size="sm" onClick={() => setAbierto("editar")} aria-label={`Editar a ${trabajador.nombre}`}>
              <Pencil aria-hidden />
              Editar
            </Button>
          )}
        </span>
      </div>
      {abierto === "credencial" && <CredencialTrabajador trabajador={trabajador} obraId={obraId} alCerrar={() => setAbierto(null)} />}
      {abierto === "editar" && <EditarTrabajador trabajador={trabajador} cuadrillas={cuadrillas} obraId={obraId} alTerminar={() => setAbierto(null)} />}
    </li>
  );
}

function EditarTrabajador({ trabajador, cuadrillas, obraId, alTerminar }: Omit<FilaProps, "puedeEditar"> & { alTerminar: () => void }) {
  const [nombre, setNombre] = useState(trabajador.nombre);
  const [cuadrilla, setCuadrilla] = useState(trabajador.cuadrilla_id);
  const [disponible, setDisponible] = useState(trabajador.disponible);
  const [ficha, setFicha] = useState<Ficha>(fichaDe(trabajador));
  const { resultado, ocupado, correr } = useAccion();
  return (
    <form
      className="flex flex-col gap-4 bg-muted p-4"
      onSubmit={(e) => {
        e.preventDefault();
        correr(() => guardarTrabajador(obraId, trabajador.id, { nombre, cuadrilla_id: cuadrilla, disponible, ...ficha }), (r) => r.ok && alTerminar());
      }}
    >
      <Field label="Nombre">
        {(p) => <Input {...p} value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={80} required />}
      </Field>
      <ElegirCuadrilla valor={cuadrilla} alCambiar={setCuadrilla} cuadrillas={cuadrillas} />
      <CamposFicha ficha={ficha} alCambiar={setFicha} />
      <Disponible valor={disponible} alCambiar={setDisponible} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="secondary" disabled={ocupado}>
          Guardar
        </Button>
        <Button type="button" variant="ghost" onClick={alTerminar} disabled={ocupado}>
          Cancelar
        </Button>
        <Button
          type="button"
          variant="destructive"
          className="ml-auto"
          disabled={ocupado}
          onClick={() => confirm(`¿Borrar a ${trabajador.nombre} de la plantilla?`) && correr(() => quitarTrabajador(obraId, trabajador.id))}
        >
          Borrar
        </Button>
      </div>
      <Aviso resultado={resultado} />
    </form>
  );
}
