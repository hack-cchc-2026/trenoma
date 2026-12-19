"use client";

import dynamic from "next/dynamic";
import { VisorPlano, type VisorPlanoProps } from "./visor-plano.tsx";

/**
 * three.js usa WebGL y `window`: la vista 3D se carga solo en el navegador y solo
 * cuando se elige "3D", así no pesa en el render del servidor ni en la primera carga.
 */
const Plano3D = dynamic(() => import("./plano-3d.tsx").then((m) => m.Plano3D), {
  ssr: false,
  loading: () => <p className="absolute inset-0 m-auto h-fit text-center text-sm text-muted-foreground">Cargando vista 3D…</p>,
});

/** Visor de la pantalla /plano: el 2D con el selector para pasar a 3D (tareas 1.2 y 1.7). */
export function VisorPlanoObra(props: Omit<VisorPlanoProps, "vista3d">) {
  return <VisorPlano {...props} vista3d={(estado) => <Plano3D {...estado} />} />;
}
