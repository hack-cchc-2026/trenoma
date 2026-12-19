"use client";

import { cn, Field, InputSugerencias, Selector } from "@trenoma/ui";
import { File, FileImage, FileSpreadsheet, FileText, Map as IconoPlano, Sparkles } from "lucide-react";
import { useState, useTransition } from "react";
import type { Resultado } from "@/app/(obra)/db/acciones";
import { CARPETA_INICIAL, type Ref } from "@/lib/archivos/reglas";

export const SIN_RED: Resultado = { ok: false, mensaje: "No se pudo guardar. Revisa la señal y vuelve a intentar." };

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
        <Selector
          {...p}
          value={valor ?? ""}
          onChange={(v) => alCambiar(v || null)}
          opciones={[{ value: "", label: "Toda la empresa" }, ...obras.map((o) => ({ value: o.id, label: o.nombre }))]}
        />
      )}
    </Field>
  );
}

export function ElegirTrabajador({ valor, alCambiar, trabajadores }: { valor: string | null; alCambiar: (v: string | null) => void; trabajadores: Ref[] }) {
  return (
    <Field label="Trabajador (opcional)" ayuda="Queda en su carpeta: contratos, exámenes, licencias. Ligarlo no se lo comparte.">
      {(p) => (
        <Selector
          {...p}
          value={valor ?? ""}
          onChange={(v) => alCambiar(v || null)}
          opciones={[{ value: "", label: "Ninguno" }, ...trabajadores.map((t) => ({ value: t.id, label: t.nombre }))]}
        />
      )}
    </Field>
  );
}

export function ElegirCarpeta({ valor, alCambiar, carpetas }: { valor: string; alCambiar: (v: string) => void; carpetas: string[] }) {
  return (
    <Field label="Carpeta" ayuda="Elige una o escribe una nueva. Con «Planos» queda en Planos.">
      {(p) => (
        <InputSugerencias
          {...p}
          value={valor}
          onChange={alCambiar}
          sugerencias={[CARPETA_INICIAL, "Contratos", "Seguridad", "Especificaciones", "Planos", ...carpetas]}
          maxLength={60}
          required
        />
      )}
    </Field>
  );
}
