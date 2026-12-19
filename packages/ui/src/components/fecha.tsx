"use client";

import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { campo } from "../lib/campo";
import { cn } from "../lib/cn";
import { DIAS, diaSemana, esFecha, fechaLarga, hoy, irAMes, MESES, partes, semanas, sumarDias, sumarMeses } from "../lib/fecha";
import { panelFlotante, useFlotante } from "../lib/flotante";
import { Button } from "./button";
import { Selector } from "./selector";

const ANIOS_ATRAS = 60;
const ANIOS_ADELANTE = 10;

interface SelectorFechaProps {
  /** "2026-12-19", o "" si no hay fecha. */
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  id?: string;
  disabled?: boolean;
  className?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
}

/** Elegir un día en un calendario. Reemplaza a `<input type="date">`. */
export function SelectorFecha({ value, onChange, placeholder = "Elige una fecha", id, disabled, className, ...aria }: SelectorFechaProps) {
  const idPanel = useId();
  const boton = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [abierto, setAbierto] = useState(false);
  const valida = esFecha(value);
  const cerrar = () => setAbierto(false);
  useFlotante({ abierto, ancla: boton, panel, cerrar, entero: true });

  const volver = () => {
    cerrar();
    boton.current?.focus();
  };

  return (
    <>
      <button
        {...aria}
        ref={boton}
        id={id}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={abierto}
        aria-controls={abierto ? idPanel : undefined}
        disabled={disabled}
        onClick={() => setAbierto(!abierto)}
        className={cn(campo, "flex min-h-11 cursor-pointer items-center gap-2 py-2 text-left font-normal disabled:cursor-default", className)}
      >
        <span className={cn("min-w-0 flex-1 truncate", !valida && "text-muted-foreground")}>{valida ? fechaLarga(value) : placeholder}</span>
        <Calendar className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </button>
      {abierto && (
        <div
          ref={panel}
          id={idPanel}
          popover="manual"
          role="dialog"
          aria-label="Elegir fecha"
          className={cn(panelFlotante, "w-88 p-3")}
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            // Cierra el calendario, no la ventana que lo contiene.
            e.preventDefault();
            e.stopPropagation();
            volver();
          }}
          onBlur={(e) => {
            const va = e.relatedTarget;
            if (va && va !== boton.current && !e.currentTarget.contains(va)) cerrar();
          }}
        >
          <Calendario
            elegida={valida ? value : ""}
            alElegir={(iso) => {
              onChange(iso);
              volver();
            }}
          />
        </div>
      )}
    </>
  );
}

/** El mes a la vista. Se monta al abrir, así que parte siempre en la fecha elegida o en hoy. */
function Calendario({ elegida, alElegir }: { elegida: string; alElegir: (iso: string) => void }) {
  const [deHoy] = useState(() => hoy());
  /** El día al que llegan las flechas; su mes es el que se ve. */
  const [dia, setDia] = useState(elegida || deHoy);
  const grilla = useRef<HTMLTableElement>(null);
  /** Al abrir y al usar las flechas el foco va al día. Con los botones de mes se queda en el botón. */
  const enfocar = useRef(true);
  useEffect(() => {
    if (enfocar.current) grilla.current?.querySelector<HTMLElement>(`[data-dia="${dia}"]`)?.focus();
    enfocar.current = false;
  }, [dia]);

  const { anio, mes } = partes(dia);
  const esteAnio = partes(deHoy).anio;
  const desde = Math.min(esteAnio - ANIOS_ATRAS, anio);
  const hasta = Math.max(esteAnio + ANIOS_ADELANTE, anio);
  const anios = Array.from({ length: hasta - desde + 1 }, (_, i) => String(hasta - i));

  function alTeclear(e: KeyboardEvent) {
    const teclas: Record<string, () => string> = {
      ArrowLeft: () => sumarDias(dia, -1),
      ArrowRight: () => sumarDias(dia, 1),
      ArrowUp: () => sumarDias(dia, -7),
      ArrowDown: () => sumarDias(dia, 7),
      Home: () => sumarDias(dia, -diaSemana(dia)),
      End: () => sumarDias(dia, 6 - diaSemana(dia)),
      PageUp: () => sumarMeses(dia, e.shiftKey ? -12 : -1),
      PageDown: () => sumarMeses(dia, e.shiftKey ? 12 : 1),
    };
    const ir = teclas[e.key];
    if (!ir) return;
    e.preventDefault();
    enfocar.current = true;
    setDia(ir());
  }

  return (
    <>
      <div className="flex items-center gap-1">
        <Button variant="ghost" size="icon" aria-label="Mes anterior" onClick={() => setDia(sumarMeses(dia, -1))}>
          <ChevronLeft aria-hidden />
        </Button>
        <Selector
          aria-label="Mes"
          value={String(mes)}
          onChange={(m) => setDia(irAMes(dia, anio, Number(m)))}
          opciones={MESES.map((m, i) => ({ value: String(i + 1), label: m[0]!.toUpperCase() + m.slice(1) }))}
          className="min-w-0 flex-1 px-2"
        />
        <Selector
          aria-label="Año"
          value={String(anio)}
          onChange={(a) => setDia(irAMes(dia, Number(a), mes))}
          opciones={anios.map((a) => ({ value: a, label: a }))}
          className="w-22 shrink-0 px-2"
        />
        <Button variant="ghost" size="icon" aria-label="Mes siguiente" onClick={() => setDia(sumarMeses(dia, 1))}>
          <ChevronRight aria-hidden />
        </Button>
      </div>
      <table ref={grilla} role="grid" aria-label={`${MESES[mes - 1]} de ${anio}`} className="mt-2 w-full table-fixed border-collapse" onKeyDown={alTeclear}>
        <thead>
          <tr>
            {DIAS.map((d) => (
              <th key={d} scope="col" abbr={d} className="rotulo h-8 text-center text-muted-foreground">
                {d.slice(0, 2)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {semanas(dia).map((semana) => (
            <tr key={semana[0]}>
              {semana.map((d) => (
                <td key={d} role="gridcell" aria-selected={d === elegida} className="p-0">
                  <button
                    type="button"
                    data-dia={d}
                    tabIndex={d === dia ? 0 : -1}
                    aria-label={fechaLarga(d)}
                    aria-current={d === deHoy ? "date" : undefined}
                    onClick={() => alElegir(d)}
                    className={cn(
                      "dato h-11 w-full cursor-pointer rounded-md text-base transition-colors hover:bg-muted",
                      d.slice(0, 7) !== dia.slice(0, 7) && "text-muted-foreground/70",
                      d === deHoy && "font-bold underline underline-offset-4",
                      d === elegida && "bg-primary text-primary-foreground hover:bg-primary-hover",
                    )}
                  >
                    {partes(d).dia}
                  </button>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-2 flex justify-between gap-2 border-t border-border pt-2">
        <Button variant="ghost" onClick={() => alElegir("")} disabled={!elegida}>
          Borrar fecha
        </Button>
        <Button variant="ghost" onClick={() => alElegir(deHoy)}>
          Hoy
        </Button>
      </div>
    </>
  );
}
