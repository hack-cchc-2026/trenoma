import { cva, type VariantProps } from "class-variance-authority";
import type { HTMLAttributes } from "react";
import { cn } from "../lib/cn";

export const badgeVariants = cva(
  "inline-flex items-center gap-1.5 whitespace-nowrap rounded-sm px-2 py-0.5 text-xs font-semibold [&_svg]:size-3.5",
  {
    variants: {
      variant: {
        neutro: "bg-muted text-foreground",
        marca: "bg-primary-soft text-primary-ink",
        contorno: "border border-border-strong text-foreground",
        rojo: "bg-rojo-suave text-rojo-tinta",
        amarillo: "bg-amarillo-suave text-amarillo-tinta",
        verde: "bg-verde-suave text-verde-tinta",
      },
    },
    defaultVariants: { variant: "neutro" },
  },
);

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

/** Etiqueta corta. Las variantes rojo/amarillo/verde son solo para prioridad: usa <SemaforoBadge>. */
export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
