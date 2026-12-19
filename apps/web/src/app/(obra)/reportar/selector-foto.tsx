"use client";

import { Button } from "@trenoma/ui";
import { Camera, Images, RefreshCw, X } from "lucide-react";
import { useEffect, useRef, type ChangeEvent } from "react";

export interface FotoElegida {
  archivo: File;
  /** URL local para la vista previa. */
  vista: string;
}

interface SelectorFotoProps {
  foto: FotoElegida | null;
  abierto: boolean;
  deshabilitado?: boolean;
  onElegir: (foto: FotoElegida) => void;
  onQuitar: () => void;
  onCerrar: () => void;
}

/**
 * Elegir la foto: con la cámara (capture abre la trasera en el celular) o desde la galería.
 * Con una foto elegida muestra la vista previa, para cambiarla o quitarla antes de enviar.
 */
export function SelectorFoto({ foto, abierto, deshabilitado, onElegir, onQuitar, onCerrar }: SelectorFotoProps) {
  const camara = useRef<HTMLInputElement>(null);
  const galeria = useRef<HTMLInputElement>(null);

  function elegido(e: ChangeEvent<HTMLInputElement>) {
    const archivo = e.target.files?.[0];
    e.target.value = ""; // Para poder elegir la misma foto otra vez.
    if (archivo) onElegir({ archivo, vista: URL.createObjectURL(archivo) });
  }

  // Libera la vista previa anterior cuando cambia o se quita.
  useEffect(() => {
    if (!foto) return;
    return () => URL.revokeObjectURL(foto.vista);
  }, [foto]);

  const entradas = (
    <>
      <input ref={camara} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-hidden onChange={elegido} />
      <input ref={galeria} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden onChange={elegido} />
    </>
  );

  const opciones = (
    <div className="grid grid-cols-2 gap-2">
      <Button variant="secondary" size="terreno" disabled={deshabilitado} onClick={() => camara.current?.click()}>
        <Camera aria-hidden /> Sacar foto
      </Button>
      <Button variant="secondary" size="terreno" disabled={deshabilitado} onClick={() => galeria.current?.click()}>
        <Images aria-hidden /> Elegir de la galería
      </Button>
    </div>
  );

  if (foto) {
    return (
      <div className="border-t border-border bg-card px-3 pt-3">
        {entradas}
        <div className="flex items-start gap-3">
          <img src={foto.vista} alt="Vista previa de la foto que vas a enviar" className="size-24 shrink-0 rounded-md border border-border object-cover" />
          <div className="min-w-0 flex-1">
            <p className="rotulo text-muted-foreground">Foto lista</p>
            <p className="mt-1 text-base leading-snug">Cuenta en una frase qué pasa y dónde, y envía.</p>
          </div>
        </div>
        {/* Acciones del capataz con guantes: 56 px de alto y a todo el ancho. */}
        <div className="mt-2 grid grid-cols-3 gap-2">
          <Button variant="ghost" size="md" className="h-14 px-2 text-base" disabled={deshabilitado} onClick={() => camara.current?.click()}>
            <RefreshCw aria-hidden /> Otra foto
          </Button>
          <Button variant="ghost" size="md" className="h-14 px-2 text-base" disabled={deshabilitado} onClick={() => galeria.current?.click()}>
            <Images aria-hidden /> Galería
          </Button>
          <Button variant="ghost" size="md" className="h-14 px-2 text-base" disabled={deshabilitado} onClick={onQuitar}>
            <X aria-hidden /> Quitar
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="border-t border-border bg-card px-3 pt-3" hidden={!abierto}>
      {entradas}
      <div className="mb-2 flex items-center justify-between">
        <p className="rotulo text-muted-foreground">Agregar foto</p>
        <Button variant="ghost" size="icon" onClick={onCerrar} aria-label="Cerrar">
          <X aria-hidden />
        </Button>
      </div>
      {opciones}
    </div>
  );
}
