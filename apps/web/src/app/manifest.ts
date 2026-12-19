import { neutro } from "@trenoma/ui/tokens";
import type { MetadataRoute } from "next";

/** Para instalar MODUAR en el celular desde "Agregar a la pantalla de inicio". Pide HTTPS, salvo en localhost. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "MODUAR",
    short_name: "MODUAR",
    description: "Reporta desde terreno, aprueba con el plano a la vista.",
    lang: "es-CL",
    start_url: "/",
    display: "standalone",
    background_color: neutro.papel,
    theme_color: neutro.papel,
    icons: [
      { src: "/icono/192", sizes: "192x192", type: "image/png" },
      { src: "/icono/512", sizes: "512x512", type: "image/png" },
    ],
  };
}
