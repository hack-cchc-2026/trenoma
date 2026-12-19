"use client";

import { Button } from "@trenoma/ui";

export default function ErrorPantalla() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-4 p-4">
      <h1 className="text-2xl">No se pudo cargar esta pantalla</h1>
      <p>Revisa la señal y vuelve a intentar.</p>
      <Button size="terreno" onClick={() => window.location.reload()}>
        Reintentar
      </Button>
    </main>
  );
}
