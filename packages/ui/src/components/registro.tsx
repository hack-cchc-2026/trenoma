import { cn } from "../lib/cn";

export interface RegistroVista {
  id: string;
  /** Quién: nombre y rol. "Carla Muñoz · Jefa de obra" o "Agente MODUAR". */
  quien: string;
  /** Qué hizo: "Aprobó el hallazgo H-031". */
  que: string;
  /** Cuándo, ya formateado: "Hoy 10:14". */
  cuando: string;
  /** Por qué (motivo escrito al cambiar o rechazar). */
  porque?: string;
  esAgente?: boolean;
}

/** Bitácora de acciones: quién, qué, cuándo y por qué. */
export function Registro({ items, className }: { items: RegistroVista[]; className?: string }) {
  return (
    <ol className={cn("relative ml-1.5 border-l border-border", className)}>
      {items.map((r) => (
        <li key={r.id} className="relative pb-4 pl-5 last:pb-0">
          <span
            className={cn(
              "absolute -left-[5px] top-1.5 size-2.5 rounded-full border-2 border-card",
              r.esAgente ? "bg-primary" : "bg-foreground",
            )}
            aria-hidden
          />
          <p className="text-sm">
            <span className="font-semibold">{r.quien}</span> <span>{r.que}</span>
          </p>
          {r.porque && <p className="mt-0.5 text-sm text-muted-foreground">Motivo: {r.porque}</p>}
          <p className="dato mt-0.5 text-xs text-muted-foreground">{r.cuando}</p>
        </li>
      ))}
    </ol>
  );
}
