"use client";

import { Check, ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState, type InputHTMLAttributes, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { campo } from "../lib/campo";
import { cn } from "../lib/cn";
import { panelFlotante, useFlotante } from "../lib/flotante";
import { alEscribir, mover, sugerir } from "../lib/lista";

export interface OpcionLista<V extends string = string> {
  value: V;
  label: string;
  icono?: ReactNode;
  /** Título bajo el que va. Las del mismo grupo tienen que venir seguidas. */
  grupo?: string;
  disabled?: boolean;
}

/** Unas ocho opciones a la vista; el resto, con scroll. */
const ALTO_LISTA = 372;

interface ListaProps {
  id: string;
  panel: RefObject<HTMLDivElement | null>;
  opciones: readonly OpcionLista[];
  activa: number;
  elegida: number;
  etiqueta?: string;
  alActivar: (i: number) => void;
  alElegir: (i: number) => void;
}

/** La lista que se abre. El foco se queda en el campo: aquí solo se marca cuál está activa. */
function Lista({ id, panel, opciones, activa, elegida, etiqueta, alActivar, alElegir }: ListaProps) {
  useEffect(() => {
    panel.current?.querySelector(`[data-indice="${activa}"]`)?.scrollIntoView({ block: "nearest" });
  }, [activa, panel]);
  return (
    <div
      ref={panel}
      id={id}
      popover="manual"
      role="listbox"
      aria-label={etiqueta}
      className={panelFlotante}
      // No le quita el foco al campo, ni activa la etiqueta que lo envuelve.
      onMouseDown={(e) => e.preventDefault()}
      onClick={(e) => e.preventDefault()}
    >
      {opciones.map((o, i) => (
        <div key={o.value} role="presentation">
          {o.grupo && o.grupo !== opciones[i - 1]?.grupo && <div className="rotulo px-3 pt-2 pb-1 text-muted-foreground">{o.grupo}</div>}
          <div
            id={`${id}-${i}`}
            data-indice={i}
            role="option"
            aria-selected={i === elegida}
            aria-disabled={o.disabled || undefined}
            onPointerMove={() => !o.disabled && i !== activa && alActivar(i)}
            onClick={() => !o.disabled && alElegir(i)}
            className={cn(
              "flex min-h-11 cursor-pointer items-center gap-2 rounded-sm px-3 py-2 text-base leading-tight",
              i === activa && "bg-muted",
              i === elegida && "font-semibold",
              o.disabled && "cursor-default text-muted-foreground",
            )}
          >
            {o.icono}
            <span className="min-w-0 flex-1 break-words">{o.label}</span>
            <Check className={cn("size-4 shrink-0", i !== elegida && "invisible")} aria-hidden />
          </div>
        </div>
      ))}
    </div>
  );
}

interface SelectorProps<V extends string> {
  value: V;
  onChange: (value: V) => void;
  opciones: readonly OpcionLista<V>[];
  /** Lo que se lee cuando `value` no es ninguna de las opciones. */
  placeholder?: string;
  id?: string;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
}

/** Elegir una opción de una lista. Reemplaza a `<select>`: se ve igual en todos los navegadores y celulares. */
export function Selector<V extends string>({ value, onChange, opciones, placeholder = "Elige una opción", id, disabled, className, ...aria }: SelectorProps<V>) {
  const idLista = useId();
  const boton = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const escrito = useRef({ texto: "", hora: 0 });
  const [abierto, setAbierto] = useState(false);
  const [activa, setActiva] = useState(-1);
  const cerrar = () => setAbierto(false);
  useFlotante({ abierto, ancla: boton, panel, cerrar, alto: ALTO_LISTA });

  const elegida = opciones.findIndex((o) => o.value === value);
  const apagadas = opciones.map((o) => Boolean(o.disabled));
  const actual = opciones[elegida];

  const abrir = () => {
    // Safari no le da el foco a un botón al tocarlo, y sin foco no llegan las teclas.
    boton.current?.focus();
    setActiva(elegida >= 0 ? elegida : mover(apagadas, -1, 1));
    setAbierto(true);
  };
  const elegir = (i: number) => {
    const o = opciones[i];
    cerrar();
    if (o && !o.disabled && o.value !== value) onChange(o.value);
  };

  function alTeclear(e: KeyboardEvent<HTMLButtonElement>) {
    if (e.ctrlKey || e.metaKey) return;
    const seguido = e.timeStamp - escrito.current.hora < 700 ? escrito.current.texto : "";
    if (e.key.length === 1 && !e.altKey && (e.key !== " " || seguido !== "")) {
      e.preventDefault();
      escrito.current = { texto: seguido + e.key, hora: e.timeStamp };
      const i = alEscribir(opciones.map((o) => o.label), apagadas, escrito.current.texto, abierto ? activa : elegida);
      if (!abierto) abrir();
      if (i >= 0) setActiva(i);
      return;
    }
    if (!abierto) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        abrir();
      }
      return;
    }
    if (e.key === "Tab") return elegir(activa);
    const teclas: Record<string, () => void> = {
      ArrowDown: () => setActiva(mover(apagadas, activa, 1)),
      ArrowUp: () => setActiva(mover(apagadas, activa, -1)),
      Home: () => setActiva(mover(apagadas, -1, 1)),
      End: () => setActiva(mover(apagadas, opciones.length, -1)),
      Enter: () => elegir(activa),
      " ": () => elegir(activa),
      Escape: cerrar,
    };
    const hacer = teclas[e.key];
    if (!hacer) return;
    // Escape cierra la lista, no la ventana que la contiene.
    e.preventDefault();
    e.stopPropagation();
    hacer();
  }

  return (
    <>
      <button
        {...aria}
        ref={boton}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={abierto}
        aria-controls={abierto ? idLista : undefined}
        aria-activedescendant={abierto && activa >= 0 ? `${idLista}-${activa}` : undefined}
        disabled={disabled}
        onClick={() => (abierto ? cerrar() : abrir())}
        onKeyDown={alTeclear}
        className={cn(campo, "flex min-h-11 cursor-pointer items-center gap-2 py-2 text-left font-normal disabled:cursor-default", className)}
      >
        {actual?.icono}
        <span className={cn("min-w-0 flex-1 truncate", !actual && "text-muted-foreground")}>{actual?.label ?? placeholder}</span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground", abierto && "rotate-180")} aria-hidden />
      </button>
      {abierto && (
        <Lista id={idLista} panel={panel} opciones={opciones} activa={activa} elegida={elegida} etiqueta={aria["aria-label"]} alActivar={setActiva} alElegir={elegir} />
      )}
    </>
  );
}

interface InputSugerenciasProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "list"> {
  value: string;
  onChange: (value: string) => void;
  sugerencias: readonly string[];
}

/** Campo de texto que sugiere valores, pero acepta cualquiera. Reemplaza a `<datalist>`. */
export function InputSugerencias({ value, onChange, sugerencias, className, ...props }: InputSugerenciasProps) {
  const idLista = useId();
  const entrada = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [pedida, setPedida] = useState(false);
  const [activa, setActiva] = useState(-1);
  const opciones = sugerir(sugerencias, value).map((s) => ({ value: s, label: s }));
  const abierto = pedida && opciones.length > 0 && !props.disabled;
  const cerrar = () => setPedida(false);
  useFlotante({ abierto, ancla: entrada, panel, cerrar, alto: ALTO_LISTA });

  const abrir = () => {
    setActiva(-1);
    setPedida(true);
  };
  const elegir = (i: number) => {
    cerrar();
    onChange(opciones[i]!.value);
  };

  function alTeclear(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!abierto) return abrir();
      const todas = opciones.map(() => false);
      setActiva(e.key === "ArrowDown" ? mover(todas, activa, 1) : mover(todas, activa < 0 ? todas.length : activa, -1));
    } else if (e.key === "Enter" && abierto && activa >= 0) {
      e.preventDefault();
      elegir(activa);
    } else if (e.key === "Escape" && abierto) {
      e.preventDefault();
      e.stopPropagation();
      cerrar();
    }
  }

  return (
    <div className="relative">
      <input
        {...props}
        ref={entrada}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={abierto}
        aria-controls={abierto ? idLista : undefined}
        aria-activedescendant={abierto && activa >= 0 ? `${idLista}-${activa}` : undefined}
        autoComplete="off"
        value={value}
        onChange={(e) => {
          abrir();
          onChange(e.target.value);
        }}
        onClick={() => (abierto ? cerrar() : abrir())}
        onKeyDown={alTeclear}
        onBlur={cerrar}
        className={cn(campo, "h-11", sugerencias.length > 0 && "pr-10", className)}
      />
      {sugerencias.length > 0 && (
        <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      )}
      {abierto && (
        <Lista
          id={idLista}
          panel={panel}
          opciones={opciones}
          activa={activa}
          elegida={opciones.findIndex((o) => o.value === value)}
          etiqueta="Sugerencias"
          alActivar={setActiva}
          alElegir={elegir}
        />
      )}
    </div>
  );
}
