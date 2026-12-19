"use client";

import { ErrorApi, LIMITE_CAD_BYTES, ResumenDibujoCad } from "@trenoma/contracts";
import { Button, cn } from "@trenoma/ui";
import { FileUp } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { revisarArchivoCad } from "@/lib/cad/api";

/** Subir un .dwg o .dxf a la obra. PLANO lo revisa, lo convierte y queda en la lista. */
export function SubirCad({ obraId, className, destino = "/plano/cad?id=" }: { obraId: string; className?: string; /** A dónde ir al terminar; se le agrega el id. */ destino?: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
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
      if (input.current) input.current.value = "";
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
      <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-dashed border-border-strong px-3 py-2 text-sm hover:bg-muted">
        <FileUp className="size-4 shrink-0" aria-hidden />
        <span className="min-w-0 flex-1 truncate">{archivo ? archivo.name : "Elegir .dwg o .dxf"}</span>
        <input
          ref={input}
          type="file"
          accept=".dwg,.dxf"
          className="sr-only"
          aria-describedby={ayuda}
          onChange={(e) => elegir(e.target.files?.[0] ?? null)}
        />
      </label>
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
