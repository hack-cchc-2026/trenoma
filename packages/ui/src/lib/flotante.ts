import { useEffect, useLayoutEffect, type RefObject } from "react";

/** Espacio hasta el borde de la pantalla y entre el campo y su panel. */
const MARGEN = 8;
const SEPARACION = 4;
const ALTO_MINIMO = 120;

/** Borde fino y la sombra del sistema, sin los estilos que trae `popover`. */
export const panelFlotante =
  "fixed inset-auto m-0 overflow-y-auto overscroll-contain rounded-md border border-border-strong bg-popover p-1 text-popover-foreground shadow-flotante";

interface OpcionesFlotante {
  abierto: boolean;
  ancla: RefObject<HTMLElement | null>;
  panel: RefObject<HTMLElement | null>;
  cerrar: () => void;
  /** Un calendario no sirve cortado: si no cabe arriba ni abajo, tapa el campo. Una lista mide el ancho del campo y tiene scroll. */
  entero?: boolean;
  /** Alto máximo en px, aunque haya más espacio. */
  alto?: number;
}

/**
 * Pone un panel pegado a su campo y encima de todo (`popover`), también dentro de un `<dialog>` o de una caja con
 * scroll. Se abre hacia arriba si abajo no cabe, y se cierra al tocar fuera.
 */
export function useFlotante({ abierto, ancla, panel, cerrar, entero = false, alto = Infinity }: OpcionesFlotante) {
  // Sin dependencias: si cambia lo que muestra el panel, se vuelve a ubicar.
  useLayoutEffect(() => {
    const el = panel.current;
    const campo = ancla.current;
    if (!abierto || !el || !campo) return;
    if (!el.matches(":popover-open")) el.showPopover();

    const ubicar = () => {
      const c = campo.getBoundingClientRect();
      const ancho = document.documentElement.clientWidth;
      if (!entero) el.style.minWidth = `${c.width}px`;
      el.style.maxWidth = `${ancho - MARGEN * 2}px`;
      el.style.left = `${Math.max(MARGEN, Math.min(c.left, ancho - el.offsetWidth - MARGEN))}px`;
      const abajo = window.innerHeight - c.bottom - SEPARACION - MARGEN;
      const arriba = c.top - SEPARACION - MARGEN;
      // `scrollHeight` es el alto completo aunque esté recortado: así no pierde el scroll al volver a ubicarlo.
      const completo = Math.min(el.scrollHeight + el.offsetHeight - el.clientHeight, alto);
      if (entero && completo > Math.max(abajo, arriba)) {
        el.style.maxHeight = `${window.innerHeight - MARGEN * 2}px`;
        el.style.top = `${Math.max(MARGEN, window.innerHeight - MARGEN - completo)}px`;
        return;
      }
      const haciaArriba = completo > abajo && arriba > abajo;
      el.style.maxHeight = `${Math.min(Math.max(haciaArriba ? arriba : abajo, ALTO_MINIMO), alto)}px`;
      el.style.top = `${haciaArriba ? c.top - SEPARACION - el.offsetHeight : c.bottom + SEPARACION}px`;
    };
    ubicar();

    const alMover = (e: Event) => {
      if (!(e.target instanceof Node && el.contains(e.target))) ubicar();
    };
    window.addEventListener("scroll", alMover, true);
    window.addEventListener("resize", ubicar);
    return () => {
      window.removeEventListener("scroll", alMover, true);
      window.removeEventListener("resize", ubicar);
    };
  });

  useEffect(() => {
    if (!abierto) return;
    const alTocar = (e: PointerEvent) => {
      const donde = e.target as Node;
      // Tocar la etiqueta también hace clic en el campo, y ese clic ya lo cierra.
      const etiquetas = ancla.current instanceof HTMLButtonElement ? [...ancla.current.labels] : [];
      if (![ancla.current, panel.current, ...etiquetas].some((n) => n?.contains(donde))) cerrar();
    };
    document.addEventListener("pointerdown", alTocar, true);
    return () => document.removeEventListener("pointerdown", alTocar, true);
  });
}
