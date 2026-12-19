"use client";

import { ErrorApi, LIMITE_CAD_BYTES, ResumenDibujoCad } from "@trenoma/contracts";
import { Button, cn, InputArchivo } from "@trenoma/ui";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { revisarArchivoCad } from "@/lib/cad/api";

/** Subir un .dwg o .dxf a la obra. PLANO lo revisa, lo convierte y queda en la lista. */
export function SubirCad({ obraId, className, destino = "/plano/cad?id=" }: { obraId: string; className?: string; /** A dónde ir al terminar; se le agrega el id. */ destino?: string }) {
  const router = useRouter();
  const ayuda = useId();
  const [archivo, setArchivo] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [subiendo, setSubiendo] = useState(false);

  const elegir = (f: File | null) => {
    setArchivo(f);
    setError(f ? revisarArchivoCad(f, LIMITE_CAD_BYTES) : null);
  };

  const subir = async () => {
    if (!archivo || revisarArchivoCad(archivo, LIMITE_CAD_BYTES)) return;
    setSubiendo(true);
    setError(null);
    try {
      const form = new FormData();
      form.set("archivo", archivo);
      form.set("obra_id", obraId);
      const res = await fetch("/plano/cad/subir", { method: "POST", body: form });
      const cuerpo: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        const e = ErrorApi.safeParse(cuerpo);
        setError(e.success ? e.data.error.mensaje : "No se pudo subir el plano. Vuelve a intentar.");
        return;
      }
      const { id } = ResumenDibujoCad.parse(cuerpo);
      setArchivo(null);
      router.push(`${destino}${encodeURIComponent(id)}`);
      router.refresh();
    } catch {
      setError("No se pudo subir el plano. Revisa la señal y vuelve a intentar.");
    } finally {
      setSubiendo(false);
    }
  };

  return (
    <section aria-label="Subir plano CAD" className={cn("flex flex-col gap-2 rounded-lg border border-border bg-card p-3", className)}>
      <h2 className="text-lg">Subir plano</h2>
      <InputArchivo archivo={archivo} onChange={elegir} accept=".dwg,.dxf" aria-describedby={ayuda}>
        Elegir .dwg o .dxf
      </InputArchivo>
      <p id={ayuda} className="text-sm text-muted-foreground">
        DWG de AutoCAD R13 a 2026, o DXF de texto. Hasta 15 MB.
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button onClick={subir} disabled={!archivo || Boolean(error) || subiendo}>
        {subiendo ? "Subiendo y leyendo el plano…" : "Subir plano"}
      </Button>
    </section>
  );
}
