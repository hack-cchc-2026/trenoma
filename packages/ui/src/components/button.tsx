import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "../lib/cn";

export const buttonVariants = cva(
  "inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap rounded-md font-semibold transition-colors duration-150 ease-obra disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-[1.15em] [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        /** Una sola acción principal por vista: Aprobar, Enviar reporte. */
        primary: "bg-primary text-primary-foreground hover:bg-primary-hover active:bg-primary-ink",
        /** Acciones secundarias: Cambiar, Ver en plano, Cancelar. */
        secondary: "border border-border-strong bg-card text-foreground hover:bg-muted active:bg-secondary",
        /** Acciones de baja jerarquía dentro de tarjetas o barras. */
        ghost: "text-foreground hover:bg-muted active:bg-secondary",
        /** Borrar o acciones irreversibles. Rechazar un hallazgo NO es destructivo: usa secondary. */
        destructive: "bg-destructive text-destructive-foreground hover:brightness-95 active:brightness-90",
      },
      size: {
        sm: "h-9 px-3 text-sm",
        md: "h-11 px-4 text-[0.9375rem]",
        lg: "h-12 px-5 text-base",
        /** Celular en terreno: 56 px de alto, ancho completo, usable con guantes. */
        terreno: "h-14 w-full px-5 text-lg",
        icon: "size-11",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export function Button({ className, variant, size, type = "button", ...props }: ButtonProps) {
  return <button type={type} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
