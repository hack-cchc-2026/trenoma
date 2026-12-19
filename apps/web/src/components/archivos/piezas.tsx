"use client";

import { cn, Field, Input } from "@trenoma/ui";
import { File, FileImage, FileSpreadsheet, FileText, Map as IconoPlano, Sparkles } from "lucide-react";
import { useState, useTransition } from "react";
import type { Resultado } from "@/app/(obra)/db/acciones";
import { CARPETA_INICIAL, type Ref } from "@/lib/archivos/reglas";

export const SIN_RED: Resultado = { ok: false, mensaje: "No se pudo guardar. Revisa la señal y vuelve a intentar." };

export const SELECT =
  "h-11 w-full rounded-md border border-input bg-card px-3 text-base text-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/20 disabled:opacity-50";

export function useAccion() {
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

export function Aviso({ resultado }: { resultado: Resultado | null }) {
  return (
    <p role="status" className={cn("text-sm empty:hidden", resultado?.ok === false && "text-destructive")}>
      {resultado?.mensaje}
    </p>
  );
}

export const fecha = (iso: string) => new Date(iso).toLocaleDateString("es-CL", { day: "numeric", month: "short", year: "numeric" });

export function Icono({ tipo, className }: { tipo: string; className?: string }) {
  const Comp = tipo === "Documento del agente" ? Sparkles : tipo === "Imagen" ? FileImage : tipo === "Planilla" ? FileSpreadsheet : tipo === "Plano CAD" ? IconoPlano : tipo === "Archivo" ? File : FileText;
  return <Comp className={className} aria-hidden />;
}

export function ElegirObra({ valor, alCambiar, obras }: { valor: string | null; alCambiar: (v: string | null) => void; obras: Ref[] }) {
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

export function ElegirTrabajador({ valor, alCambiar, trabajadores }: { valor: string | null; alCambiar: (v: string | null) => void; trabajadores: Ref[] }) {
  return (
    <Field label="Trabajador (opcional)" ayuda="Queda en su carpeta: contratos, exámenes, licencias. Ligarlo no se lo comparte.">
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

export function ElegirCarpeta({ valor, alCambiar, carpetas, id }: { valor: string; alCambiar: (v: string) => void; carpetas: string[]; id: string }) {
  return (
    <Field label="Carpeta" ayuda="Elige una o escribe una nueva. Con «Planos» queda en Planos.">
      {(p) => (
        <>
          <Input {...p} value={valor} onChange={(e) => alCambiar(e.target.value)} list={id} maxLength={60} required />
          <datalist id={id}>
            {[...new Set([CARPETA_INICIAL, "Contratos", "Seguridad", "Especificaciones", "Planos", ...carpetas])]
              .map((c) => (
                <option key={c} value={c} />
              ))}
          </datalist>
        </>
      )}
    </Field>
  );
}
