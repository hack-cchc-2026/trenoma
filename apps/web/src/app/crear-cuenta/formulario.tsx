"use client";

import { Button, Field, Input } from "@trenoma/ui";
import { useActionState, useState } from "react";
import { CLAVE_MINIMA } from "@/lib/cuentas/reglas";
import { crearCuenta } from "./acciones";

interface Props {
  /** Código del enlace, o null si crea su propia empresa. */
  invitacion: string | null;
  /** Correo de la cuenta abierta que todavía no tiene empresa. */
  correoAbierto: string | null;
}

export function FormularioCuenta({ invitacion, correoAbierto }: Props) {
  const [estado, accion, enviando] = useActionState(crearCuenta, null);
  // Controlados para que no se borren si algo falla.
  const [valores, setValores] = useState({ nombre: "", empresa: "", correo: "" });
  const [ejemplo, setEjemplo] = useState(true);
  const campo = (nombre: keyof typeof valores) => ({
    name: nombre,
    required: true,
    value: valores[nombre],
    onChange: (e: { target: { value: string } }) => setValores((v) => ({ ...v, [nombre]: e.target.value })),
  });

  if (estado && "confirmar" in estado) {
    return (
      <div role="status" className="rounded-lg border border-border bg-card p-4">
        <h2 className="text-xl">Confirma tu correo</h2>
        <p className="mt-2">
          Te enviamos un enlace a <strong className="break-all">{estado.confirmar}</strong>. Ábrelo y después entra con tu clave para terminar.
        </p>
        <p className="mt-2 text-sm text-muted-foreground">Si ya tenías cuenta con ese correo, no llega nada: entra con tu clave.</p>
      </div>
    );
  }

  return (
    <form action={accion} className="flex flex-col gap-4">
      {invitacion && <input type="hidden" name="invitacion" value={invitacion} />}
      {!invitacion && (
        <Field label="Empresa">
          {(p) => <Input {...p} {...campo("empresa")} maxLength={80} autoComplete="organization" placeholder="Constructora Andes Sur" />}
        </Field>
      )}
      <Field label="Tu nombre">{(p) => <Input {...p} {...campo("nombre")} maxLength={80} autoComplete="name" placeholder="Carla Muñoz" />}</Field>
      {!correoAbierto && (
        <>
          <Field label="Correo">{(p) => <Input {...p} {...campo("correo")} type="email" autoComplete="username" />}</Field>
          <Field label="Clave" ayuda={`Al menos ${CLAVE_MINIMA} caracteres.`}>
            {(p) => <Input {...p} name="clave" type="password" autoComplete="new-password" minLength={CLAVE_MINIMA} maxLength={72} required />}
          </Field>
        </>
      )}
      {!invitacion && (
        <label className="flex min-h-11 items-start gap-3">
          <input
            type="checkbox"
            name="ejemplo"
            checked={ejemplo}
            onChange={(e) => setEjemplo(e.target.checked)}
            className="mt-1 size-5 shrink-0 accent-primary"
          />
          <span>
            Partir con una obra de ejemplo
            <span className="block text-sm text-muted-foreground">Recintos, partidas y cuadrillas ficticias, para probar de inmediato.</span>
          </span>
        </label>
      )}
      <p role="alert" className="text-destructive empty:hidden">
        {estado?.error}
      </p>
      <Button type="submit" size="terreno" disabled={enviando}>
        {enviando ? "Creando…" : invitacion ? "Unirme" : correoAbierto ? "Crear empresa" : "Crear cuenta"}
      </Button>
    </form>
  );
}
