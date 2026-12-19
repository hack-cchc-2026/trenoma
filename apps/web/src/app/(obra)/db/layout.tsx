import type { ReactNode } from "react";
import { PestanasDb } from "@/components/db/pestanas";

/** Sección DB: archivos de la empresa y plantilla de trabajadores de la obra. */
export default function LayoutDb({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-4 md:px-8 md:py-6">
      <header className="flex flex-col gap-4 print:hidden">
        <h1 className="text-3xl">DB</h1>
        <PestanasDb />
      </header>
      {children}
    </div>
  );
}
