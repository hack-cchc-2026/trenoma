import type { ReactNode } from "react";

/** Pantalla que todavía no tiene datos. */
export function Vacio({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8">
      <h1 className="text-3xl">{titulo}</h1>
      <p className="mt-2">{children}</p>
    </div>
  );
}
