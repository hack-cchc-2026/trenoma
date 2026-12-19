import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "MODUAR",
  description: "Reporta desde terreno, aprueba con el plano a la vista.",
  appleWebApp: { capable: true, title: "MODUAR" },
  icons: { icon: "/icono/192", apple: "/icono/180" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function LayoutRaiz({ children }: { children: ReactNode }) {
  return (
    <html lang="es-CL">
      <body>{children}</body>
    </html>
  );
}
