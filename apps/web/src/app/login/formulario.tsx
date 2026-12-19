"use client";

import { Button, Field, Input } from "@trenoma/ui";
import { useActionState, useState } from "react";
import { entrar } from "./acciones";

export function FormularioLogin() {
  const [error, accion, enviando] = useActionState(entrar, null);
  // Controlado para que no se borre si la clave está mala.
  const [correo, setCorreo] = useState("");
  return (
    <form action={accion} className="flex flex-col gap-4">
      <Field label="Correo">
        {(p) => (
          <Input
            {...p}
            name="correo"
            type="email"
            autoComplete="username"
            required
            value={correo}
            onChange={(e) => setCorreo(e.target.value)}
          />
        )}
      </Field>
      <Field label="Clave">
        {(p) => <Input {...p} name="clave" type="password" autoComplete="current-password" required />}
      </Field>
      <p role="alert" className="text-destructive empty:hidden">
        {error}
      </p>
      <Button type="submit" size="terreno" disabled={enviando}>
        {enviando ? "Entrando…" : "Entrar"}
      </Button>
    </form>
  );
}
