"use client";

import { Badge, Button, buttonVariants, Card, cn, Field, Input } from "@trenoma/ui";
import { createClient } from "@supabase/supabase-js";
import { Download, File, FileImage, FileSpreadsheet, FileText, Map as IconoPlano, Pencil, Search, Upload, Users, X } from "lucide-react";
import Link from "next/link";
import { useMemo, useRef, useState, useTransition } from "react";
import {
  CARPETA_INICIAL,
  carpetasDe,
  filtrarArchivos,
  LIMITE_ARCHIVO,
  ORIGEN,
  pesoLegible,
  SIN_FILTRO,
  type ArchivoVista,
  type Filtro,
  type OrigenArchivo,
  type Ref,
} from "@/lib/archivos/reglas";
import type { PantallaArchivos as Datos } from "@/lib/archivos/servidor";
import { abrirArchivo, anularSubida, borrar, compartir, empezarSubida, guardarArchivo, subirArchivoEjemplo, terminarSubida, type Resultado } from "./acciones";

const SIN_RED: Resultado = { ok: false, mensaje: "No se pudo guardar. Revisa la señal y vuelve a intentar." };
const LIMITE_EJEMPLO = 1024 * 1024;

const SELECT =
  "h-11 w-full rounded-md border border-input bg-card px-3 text-base text-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/20 disabled:opacity-50";

function useAccion() {
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [ocupado, iniciar] = useTransition();
  const correr = (accion: () => Promise<Resultado>, despues?: (r: Resultado) => void) =>
    iniciar(async () => {
      const r = await accion().catch(() => SIN_RED);
      setResultado(r);
      despues?.(r);
    });
  return { resultado, setResultado, ocupado, correr };
}

function Aviso({ resultado }: { resultado: Resultado | null }) {
  return (
    <p role="status" className={cn("text-sm empty:hidden", resultado?.ok === false && "text-destructive")}>
      {resultado?.mensaje}
    </p>
  );
}

const fecha = (iso: string) => new Date(iso).toLocaleDateString("es-CL", { day: "numeric", month: "short", year: "numeric" });

function Icono({ tipo, className }: { tipo: string; className?: string }) {
  const Comp = tipo === "Imagen" ? FileImage : tipo === "Planilla" ? FileSpreadsheet : tipo === "Plano CAD" ? IconoPlano : tipo === "Archivo" ? File : FileText;
  return <Comp className={className} aria-hidden />;
}

type Props = Datos & { trabajadorInicial: string | null };

export function PantallaArchivos({ archivos, personas, obras, trabajadores, veTodo, yo, storage, aviso, error, trabajadorInicial }: Props) {
  const [filtro, setFiltro] = useState<Filtro>({ ...SIN_FILTRO, trabajador: trabajadorInicial ?? "todos" });
  const visibles = useMemo(() => filtrarArchivos(archivos, filtro), [archivos, filtro]);
  const carpetas = useMemo(() => carpetasDe(archivos), [archivos]);
  const pesoTotal = visibles.reduce((n, a) => n + (a.peso ?? 0), 0);
  const trabajadorFiltrado = trabajadores.find((t) => t.id === filtro.trabajador);
  const cambiar = (parte: Partial<Filtro>) => setFiltro((f) => ({ ...f, ...parte }));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <p>
          {veTodo
            ? "Ves todos los archivos de la empresa."
            : "Ves los archivos que subiste y los que te compartieron. La jefa de obra y administración ven todos."}
        </p>
        {aviso && <p className="text-sm text-muted-foreground">{aviso}</p>}
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
      </div>

      <Subir obras={obras} trabajadores={trabajadores} carpetas={carpetas} storage={storage} />

      <section aria-labelledby="lista-archivos" className="flex flex-col gap-3">
        <h2 id="lista-archivos" className="text-2xl">
          {visibles.length === 1 ? "1 archivo" : `${visibles.length} archivos`}
          {pesoTotal > 0 && <span className="dato ml-2 text-base text-muted-foreground">{pesoLegible(pesoTotal)}</span>}
        </h2>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Buscar" className="sm:col-span-2 lg:col-span-1">
            {(p) => (
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input {...p} type="search" value={filtro.texto} onChange={(e) => cambiar({ texto: e.target.value })} placeholder="Nombre, tipo o persona" className="pl-10" />
              </div>
            )}
          </Field>
          <Field label="Origen">
            {(p) => (
              <select {...p} value={filtro.origen} onChange={(e) => cambiar({ origen: e.target.value as OrigenArchivo | "todos" })} className={SELECT}>
                <option value="todos">Todos</option>
                {(Object.keys(ORIGEN) as OrigenArchivo[]).map((o) => (
                  <option key={o} value={o}>
                    {ORIGEN[o]}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Carpeta">
            {(p) => (
              <select {...p} value={filtro.carpeta} onChange={(e) => cambiar({ carpeta: e.target.value })} className={SELECT}>
                <option value="todas">Todas</option>
                {carpetas.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Construcción">
            {(p) => (
              <select {...p} value={filtro.obra} onChange={(e) => cambiar({ obra: e.target.value })} className={SELECT}>
                <option value="todas">Todas</option>
                <option value="empresa">Toda la empresa</option>
                {obras.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.nombre}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>

        {trabajadorFiltrado && (
          <p className="flex flex-wrap items-center gap-2">
            Documentos de <strong>{trabajadorFiltrado.nombre}</strong>
            <Button variant="ghost" size="sm" onClick={() => cambiar({ trabajador: "todos" })}>
              <X aria-hidden />
              Ver todos
            </Button>
          </p>
        )}

        {visibles.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border-strong p-8 text-center text-muted-foreground">
            {archivos.length === 0 ? "Todavía no hay archivos. Sube el primero arriba." : "Ningún archivo calza con los filtros."}
          </p>
        ) : (
          <Card className="divide-y divide-border">
            {visibles.map((a) => (
              <FilaArchivo key={a.id} archivo={a} obras={obras} trabajadores={trabajadores} personas={personas} carpetas={carpetas} yo={yo} />
            ))}
          </Card>
        )}
      </section>
    </div>
  );
}

function ElegirObra({ valor, alCambiar, obras }: { valor: string | null; alCambiar: (v: string | null) => void; obras: Ref[] }) {
  return (
    <Field label="Construcción">
      {(p) => (
        <select {...p} value={valor ?? ""} onChange={(e) => alCambiar(e.target.value || null)} className={SELECT}>
          <option value="">Toda la empresa</option>
          {obras.map((o) => (
            <option key={o.id} value={o.id}>
              {o.nombre}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

function ElegirTrabajador({ valor, alCambiar, trabajadores }: { valor: string | null; alCambiar: (v: string | null) => void; trabajadores: Ref[] }) {
  return (
    <Field label="Trabajador (opcional)" ayuda="Para contratos, exámenes o licencias. Ligarlo no se lo comparte.">
      {(p) => (
        <select {...p} value={valor ?? ""} onChange={(e) => alCambiar(e.target.value || null)} className={SELECT}>
          <option value="">Ninguno</option>
          {trabajadores.map((t) => (
            <option key={t.id} value={t.id}>
              {t.nombre}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

function ElegirCarpeta({ valor, alCambiar, carpetas, id }: { valor: string; alCambiar: (v: string) => void; carpetas: string[]; id: string }) {
  return (
    <Field label="Carpeta" ayuda="Elige una o escribe una nueva.">
      {(p) => (
        <>
          <Input {...p} value={valor} onChange={(e) => alCambiar(e.target.value)} list={id} maxLength={60} required />
          <datalist id={id}>
            {[...new Set([CARPETA_INICIAL, "Contratos", "Seguridad", "Especificaciones", ...carpetas])]
              .filter((c) => !["Fotos de hallazgos", "Planos CAD"].includes(c))
              .map((c) => (
                <option key={c} value={c} />
              ))}
          </datalist>
        </>
      )}
    </Field>
  );
}

function Subir({ obras, trabajadores, carpetas, storage }: Pick<Datos, "obras" | "trabajadores" | "storage"> & { carpetas: string[] }) {
  const [archivo, setArchivo] = useState<globalThis.File | null>(null);
  const [nombre, setNombre] = useState("");
  const [carpeta, setCarpeta] = useState(CARPETA_INICIAL);
  const [obra, setObra] = useState<string | null>(null);
  const [trabajador, setTrabajador] = useState<string | null>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const { resultado, setResultado, ocupado, correr } = useAccion();
  const limite = storage ? LIMITE_ARCHIVO : LIMITE_EJEMPLO;

  const limpiar = () => {
    setArchivo(null);
    setNombre("");
    setTrabajador(null);
    if (entrada.current) entrada.current.value = "";
  };

  const subir = async (a: globalThis.File): Promise<Resultado> => {
    const datos = { nombre: nombre.trim() || a.name, carpeta, obra_id: obra, trabajador_id: trabajador, tipo: a.type.slice(0, 150), peso: a.size };
    if (!storage) {
      const formulario = new FormData();
      formulario.set("archivo", a);
      formulario.set("datos", JSON.stringify(datos));
      return subirArchivoEjemplo(formulario);
    }
    const empezada = await empezarSubida(datos);
    if (!empezada.ok || !empezada.subida) return empezada;
    const { id, ruta, token } = empezada.subida;
    // Directo a Storage desde el navegador: no pasa por Nginx (15 MB) ni por el servidor de la app.
    const { error } = await createClient(storage.url, storage.llave, { auth: { persistSession: false } })
      .storage.from("archivos")
      .uploadToSignedUrl(ruta, token, a, { contentType: a.type || "application/octet-stream" });
    if (error) {
      await anularSubida(id);
      return { ok: false, mensaje: "No se pudo subir el archivo. Revisa la señal y vuelve a intentar." };
    }
    return terminarSubida(datos.nombre);
  };

  return (
    <Card className="p-4">
      <h2 className="text-xl">Subir archivo</h2>
      <form
        className="mt-3 grid gap-4 md:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!archivo) return setResultado({ ok: false, mensaje: "Elige un archivo." });
          if (archivo.size > limite) {
            return setResultado({
              ok: false,
              mensaje: storage ? "El archivo pesa más de 25 MB. Comprímelo o divídelo antes de subirlo." : "En modo de ejemplo el tope es 1 MB.",
            });
          }
          correr(() => subir(archivo), (r) => r.ok && limpiar());
        }}
      >
        <Field label="Archivo" ayuda={`Hasta ${pesoLegible(limite)}.`} className="md:col-span-2">
          {(p) => (
            <input
              {...p}
              ref={entrada}
              type="file"
              onChange={(e) => {
                const a = e.target.files?.[0] ?? null;
                setArchivo(a);
                setNombre(a?.name ?? "");
                setResultado(null);
              }}
              className="min-h-11 w-full rounded-md border border-input bg-card px-3 py-2 text-base file:mr-3 file:rounded-md file:border-0 file:bg-muted file:px-3 file:py-1.5 file:font-semibold file:text-foreground"
            />
          )}
        </Field>
        {archivo && (
          <p className="dato text-sm text-muted-foreground md:col-span-2">
            {archivo.type || "Tipo desconocido"} · {pesoLegible(archivo.size)}
          </p>
        )}
        <Field label="Nombre">{(p) => <Input {...p} value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={200} placeholder="El del archivo" />}</Field>
        <ElegirCarpeta valor={carpeta} alCambiar={setCarpeta} carpetas={carpetas} id="carpetas-subir" />
        <ElegirObra valor={obra} alCambiar={setObra} obras={obras} />
        <ElegirTrabajador valor={trabajador} alCambiar={setTrabajador} trabajadores={trabajadores} />
        <div className="flex flex-col gap-2 md:col-span-2">
          <Button type="submit" disabled={ocupado} className="md:self-start">
            <Upload aria-hidden />
            {ocupado ? "Subiendo…" : "Subir archivo"}
          </Button>
          <Aviso resultado={resultado} />
        </div>
      </form>
    </Card>
  );
}

interface FilaProps {
  archivo: ArchivoVista;
  obras: Ref[];
  trabajadores: Ref[];
  personas: Ref[];
  carpetas: string[];
  yo: string;
}

export function FilaArchivo({ archivo: a, obras, trabajadores, personas, carpetas, yo }: FilaProps) {
  const [editando, setEditando] = useState(false);
  const { resultado, ocupado, correr } = useAccion();
  const detalles = [a.tipo, pesoLegible(a.peso), a.carpeta, a.obra?.nombre ?? "Toda la empresa", fecha(a.creado_en)];

  return (
    <div className="flex flex-col">
      <div className="flex flex-wrap items-start gap-3 p-4">
        <Icono tipo={a.tipo} className="mt-0.5 size-6 shrink-0 text-muted-foreground" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="break-words text-base font-semibold">{a.nombre}</span>
          <span className="text-sm text-muted-foreground">{detalles.join(" · ")}</span>
          <span className="flex flex-wrap items-center gap-2 text-sm">
            {a.subido_por && <span>{a.subido_por.id === yo ? "Lo subiste tú" : `Subido por ${a.subido_por.nombre}`}</span>}
            {a.origen !== "subido" && <Badge variant="contorno">{ORIGEN[a.origen]}</Badge>}
            {a.trabajador && <Badge variant="neutro">Trabajador: {a.trabajador.nombre}</Badge>}
            {a.compartido_con.length > 0 && (
              <Badge variant="marca">
                <Users className="mr-1 inline size-3.5" aria-hidden />
                {a.compartido_con.some((p) => p.id === yo) && a.subido_por?.id !== yo
                  ? "Te lo compartieron"
                  : `Compartido con ${a.compartido_con.length === 1 ? a.compartido_con[0]!.nombre : `${a.compartido_con.length} personas`}`}
              </Badge>
            )}
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          {a.enlace ? (
            <Link href={a.enlace} className={buttonVariants({ variant: "secondary", size: "sm" })}>
              <IconoPlano aria-hidden />
              Ver plano
            </Link>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              disabled={ocupado}
              onClick={() =>
                correr(
                  () => abrirArchivo(a.id).then((r) => (r.ok && r.enlace ? (window.open(r.enlace, "_blank", "noopener"), { ok: true, mensaje: "" }) : r)),
                )
              }
              aria-label={`Abrir ${a.nombre}`}
            >
              <Download aria-hidden />
              Abrir
            </Button>
          )}
          {a.puede_editar && !editando && (
            <Button variant="ghost" size="sm" onClick={() => setEditando(true)} aria-label={`Editar ${a.nombre}`}>
              <Pencil aria-hidden />
              Editar
            </Button>
          )}
        </div>
      </div>
      {resultado?.mensaje && (
        <div className="px-4 pb-3">
          <Aviso resultado={resultado} />
        </div>
      )}
      {editando && (
        <EditarArchivo archivo={a} obras={obras} trabajadores={trabajadores} personas={personas} carpetas={carpetas} yo={yo} alTerminar={() => setEditando(false)} />
      )}
    </div>
  );
}

function EditarArchivo({ archivo: a, obras, trabajadores, personas, carpetas, yo, alTerminar }: FilaProps & { alTerminar: () => void }) {
  const [nombre, setNombre] = useState(a.nombre);
  const [carpeta, setCarpeta] = useState(a.carpeta);
  const [obra, setObra] = useState<string | null>(a.obra?.id ?? null);
  const [trabajador, setTrabajador] = useState<string | null>(a.trabajador?.id ?? null);
  const [con, setCon] = useState<string[]>(a.compartido_con.map((p) => p.id));
  const { resultado, ocupado, correr } = useAccion();
  const otros = personas.filter((p) => p.id !== yo && p.id !== a.subido_por?.id);

  return (
    <div className="flex flex-col gap-4 bg-muted p-4">
      <form
        className="grid gap-4 md:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          correr(() => guardarArchivo(a.id, { nombre, carpeta, obra_id: obra, trabajador_id: trabajador }));
        }}
      >
        <Field label="Nombre">{(p) => <Input {...p} value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={200} required />}</Field>
        <ElegirCarpeta valor={carpeta} alCambiar={setCarpeta} carpetas={carpetas} id={`carpetas-${a.id}`} />
        <ElegirObra valor={obra} alCambiar={setObra} obras={obras} />
        <ElegirTrabajador valor={trabajador} alCambiar={setTrabajador} trabajadores={trabajadores} />
        <div className="md:col-span-2">
          <Button type="submit" variant="secondary" disabled={ocupado}>
            Guardar cambios
          </Button>
        </div>
      </form>

      <fieldset className="flex flex-col gap-2">
        <legend className="text-base font-semibold">Compartir con</legend>
        <p className="text-sm text-muted-foreground">Quien lo recibe lo ve en su DB, pero no lo cambia ni lo borra.</p>
        {otros.length === 0 ? (
          <p className="text-sm text-muted-foreground">No hay otras personas en la empresa.</p>
        ) : (
          <div className="grid gap-1 sm:grid-cols-2">
            {otros.map((p) => (
              <label key={p.id} className="flex min-h-11 items-center gap-3">
                <input
                  type="checkbox"
                  checked={con.includes(p.id)}
                  onChange={(e) => setCon((c) => (e.target.checked ? [...c, p.id] : c.filter((x) => x !== p.id)))}
                  className="size-5 shrink-0 accent-primary"
                />
                {p.nombre}
              </label>
            ))}
          </div>
        )}
        <Button type="button" variant="secondary" className="self-start" disabled={ocupado} onClick={() => correr(() => compartir(a.id, con))}>
          <Users aria-hidden />
          Guardar a quién se comparte
        </Button>
      </fieldset>

      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="ghost" onClick={alTerminar} disabled={ocupado}>
          Cerrar
        </Button>
        <Button
          type="button"
          variant="destructive"
          className="ml-auto"
          disabled={ocupado}
          onClick={() => confirm(`¿Borrar ${a.nombre}? No se puede deshacer.`) && correr(() => borrar(a.id))}
        >
          Borrar archivo
        </Button>
      </div>
      <Aviso resultado={resultado} />
    </div>
  );
}
