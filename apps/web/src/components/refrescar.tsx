"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Trae lo nuevo cada cierto tiempo mientras la pantalla está a la vista, sin perder lo que la persona tiene abierto. */
export function Refrescar({ cadaMs = 20_000 }: { cadaMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    const reloj = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, cadaMs);
    return () => clearInterval(reloj);
  }, [router, cadaMs]);
  return null;
}
