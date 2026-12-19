"use client";

import { rutaLegible, ubicarArchivo, type NodoCarpeta } from "@trenoma/contracts";
import { createClient } from "@supabase/supabase-js";
import { Button, Card, Field, Input } from "@trenoma/ui";
import { FolderOpen, Upload, X } from "lucide-react";
import { useRef, useState } from "react";
import { anularSubida, empezarSubida, subirArchivoEjemplo, terminarSubida, type Resultado } from "@/app/(obra)/db/acciones";
import { datosDeCarpeta, LIMITE_ARCHIVO, pesoLegible } from "@/lib/archivos/reglas";
import type { PantallaArchivos } from "@/lib/archivos/servidor";
import { Aviso, ElegirCarpeta, ElegirObra, ElegirTrabajador, useAccion } from "./piezas";

const LIMITE_EJEMPLO = 1024 * 1024;

interface Props extends Pick<PantallaArchivos, "obras" | "trabajadores" | "storage"> {
  carpetas: string[];
  /** Carpeta abierta: el formulario parte con ella. */
  ruta: NodoCarpeta[];
  alCerrar: () => void;
}

export function SubirArchivo({ obras, trabajadores, carpetas, storage, ruta, alCerrar }: Props) {
  const inicial = datosDeCarpeta(ruta);
  const [archivo, setArchivo] = useState<globalThis.File | null>(null);
  const [nombre, setNombre] = useState("");
  const [carpeta, setCarpeta] = useState(inicial.carpeta);
  const [obra, setObra] = useState<string | null>(null);
  const [trabajador, setTrabajador] = useState<string | null>(inicial.trabajador_id);
  const entrada = useRef<HTMLInputElement>(null);
  const { resultado, setResultado, ocupado, correr } = useAccion();
  const limite = storage ? LIMITE_ARCHIVO : LIMITE_EJEMPLO;

  const limpiar = () => {
    setArchivo(null);
    setNombre("");
    if (entrada.current) entrada.current.value = "";
  };

  const destino = rutaLegible(
    ubicarArchivo({ origen: "subido", nombre: nombre.trim() || archivo?.name || "", carpeta, trabajador: trabajadores.find((t) => t.id === trabajador) }),
  );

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
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-xl">Subir archivo</h2>
        <Button variant="ghost" size="sm" onClick={alCerrar}>
          <X aria-hidden />
          Cerrar
        </Button>
      </div>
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
          <p className="flex flex-wrap items-center gap-1.5">
            <FolderOpen className="size-5 shrink-0 text-muted-foreground" aria-hidden />
            Va a quedar en <strong>{destino}</strong>
          </p>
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
