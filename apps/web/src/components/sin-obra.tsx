import { buttonVariants } from "@trenoma/ui";
import Link from "next/link";
import type { FaltaObra } from "@/lib/falta-obra";
import { Refrescar } from "./refrescar";
import { Reintentar } from "./reintentar";

/** Pantalla de una sección cuando no hay ninguna construcción que mostrar. */
export function SinObra({ seccion, falta }: { seccion: string; falta: FaltaObra }) {
  const { titulo, detalle, accion } = falta;
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-8">
      {/* Cuando alguien crea la construcción, o vuelve la señal, la pantalla aparece sola. */}
      <Refrescar />
      <h1 className="text-3xl">{seccion}</h1>
      <section
        role={accion === "reintentar" ? "alert" : undefined}
        className="flex flex-col items-start gap-3 rounded-lg border border-border bg-card p-5"
      >
        <h2 className="text-xl">{titulo}</h2>
        <p>{detalle}</p>
        {accion === "reintentar" ? (
          <Reintentar />
        ) : (
          accion && (
            <Link href={accion.ruta} className={buttonVariants({ variant: "primary" })}>
              {accion.texto}
            </Link>
          )
        )}
      </section>
    </div>
  );
}
