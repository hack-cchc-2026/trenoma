"use client";

import { rutaLegible } from "@trenoma/contracts";
import { Badge, Button, buttonVariants, cn, Field, Input } from "@trenoma/ui";
import { Download, FileText, FolderOpen, Map as IconoPlano, Pencil, Sparkles, Users } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { abrirArchivo, borrar, compartir, guardarArchivo } from "@/app/(obra)/db/acciones";
import { CARPETA_INICIAL, ORIGEN, pesoLegible, type ArchivoVista, type Ref } from "@/lib/archivos/reglas";
import { Aviso, ElegirCarpeta, ElegirObra, ElegirTrabajador, fecha, Icono, useAccion } from "./piezas";

interface FilaProps {
  archivo: ArchivoVista;
  obras: Ref[];
  trabajadores: Ref[];
  personas: Ref[];
  carpetas: string[];
  yo: string;
  /** En resultados de búsqueda dice en qué carpeta está. */
  conRuta?: boolean;
  /** El que se abrió desde un enlace del chat. */
  destacado?: boolean;
}

export function FilaArchivo({ archivo: a, obras, trabajadores, personas, carpetas, yo, conRuta = false, destacado = false }: FilaProps) {
  const [editando, setEditando] = useState(false);
  const { resultado, ocupado, correr } = useAccion();
  const deIa = a.origen === "ia";
  const propuesta = a.ruta.at(-1)?.id === "propuesta";
  // Lo que escribió la persona en Carpeta solo aporta si la carpeta en que está no lo dice ya ("Contratos" dentro de J. Reyes).
  const etiqueta = a.origen === "subido" && a.ruta[0]?.id === "trabajadores" && a.carpeta !== CARPETA_INICIAL ? a.carpeta : null;
  const detalles = [etiqueta, a.tipo, a.peso !== null && pesoLegible(a.peso), a.obra?.nombre ?? "Toda la empresa", fecha(a.creado_en)].filter(Boolean);

  return (
    <div className={cn("flex flex-col", destacado && "bg-primary-soft")}>
      <div className="flex flex-wrap items-start gap-3 p-4">
        <Icono tipo={a.tipo} className="mt-0.5 size-6 shrink-0 text-muted-foreground" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="break-words text-base font-semibold">{a.nombre}</span>
          <span className="text-sm text-muted-foreground">{detalles.join(" · ")}</span>
          {conRuta && (
            <span className="flex items-center gap-1.5 text-sm">
              <FolderOpen className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              {rutaLegible(a.ruta)}
            </span>
          )}
          <span className="flex flex-wrap items-center gap-2 text-sm">
            {a.subido_por && <span>{a.subido_por.id === yo ? "Lo subiste tú" : `Subido por ${a.subido_por.nombre}`}</span>}
            {propuesta && (
              <Badge variant="marca" className="borde-propuesta">
                <Sparkles aria-hidden />
                Propuesta del agente
              </Badge>
            )}
            {deIa && !propuesta && <Badge variant="contorno">{ORIGEN.ia}</Badge>}
            {a.trabajador && (deIa || conRuta) && <Badge variant="neutro">Trabajador: {a.trabajador.nombre}</Badge>}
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
        {/* En el celular van debajo, para que el nombre se lea entero. */}
        <div className="flex w-full flex-wrap gap-2 pl-9 sm:w-auto sm:pl-0">
          {a.enlace ? (
            <Link href={a.enlace} className={buttonVariants({ variant: "secondary", size: "sm" })} aria-label={`Ver ${a.nombre}`}>
              {deIa ? <FileText aria-hidden /> : <IconoPlano aria-hidden />}
              {deIa ? "Ver documento" : "Ver plano"}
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
