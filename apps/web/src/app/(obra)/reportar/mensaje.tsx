"use client";

import { AgentePensando, HallazgoCard, MensajeChat } from "@trenoma/ui";
import { Check, Sparkles } from "lucide-react";
import { fotoDe, textoDe, type MensajeObra } from "@/lib/chat/mensajes";
import { vistaDeHallazgo } from "@/lib/chat/vista";

/** Qué hace cada herramienta del agente (services/agente), dicho para el capataz. */
const HERRAMIENTAS: Record<string, string> = {
  buscar_recintos: "ubicar en el plano",
  buscar_partidas: "buscar la partida",
  ver_cuadrillas: "revisar las cuadrillas",
  ver_hallazgos: "revisar hallazgos anteriores",
  ver_soluciones: "ver cómo se resuelve",
  ver_hallazgo: "leer el hallazgo",
  contar_hallazgos: "contar hallazgos",
  ver_registro: "revisar el registro",
  ver_obra: "revisar la obra",
  ver_trabajos: "ver qué tiene cada persona",
  avisar_trabajos: "repartir y avisar el trabajo",
  proponer_hallazgo: "proponer el hallazgo",
};

/** Nombre legible de una herramienta: el de la tabla, o "clasificar_foto" → "clasificar foto". */
const nombreHerramienta = (tipo: string) => {
  const id = tipo.replace(/^tool-/, "");
  return HERRAMIENTAS[id] ?? id.replaceAll("_", " ");
};

/** Un mensaje del chat: burbuja del capataz o respuesta del agente con sus herramientas y propuestas. */
export function Mensaje({ mensaje, nombre }: { mensaje: MensajeObra; nombre: string }) {
  if (mensaje.role === "user") {
    const texto = textoDe(mensaje);
    return (
      <MensajeChat autor="persona" nombre={nombre} fotoUrl={fotoDe(mensaje)?.url}>
        {texto && <p className="whitespace-pre-wrap">{texto}</p>}
      </MensajeChat>
    );
  }
  if (mensaje.role !== "assistant") return null;

  return (
    <div className="flex flex-col gap-2">
      {mensaje.parts.map((parte, i) => {
        const clave = `${mensaje.id}-${i}`;
        if (parte.type === "text") {
          if (!parte.text.trim()) return null;
          return (
            <MensajeChat key={clave} autor="agente" nombre="Agente MODUAR">
              <p className="whitespace-pre-wrap">{parte.text}</p>
            </MensajeChat>
          );
        }
        if (parte.type === "data-aviso") {
          return (
            <p key={clave} className="rotulo pl-10 text-muted-foreground">
              {parte.data}
            </p>
          );
        }
        if (parte.type === "data-hallazgo") {
          return <HallazgoCard key={clave} hallazgo={vistaDeHallazgo(parte.data)} className="ml-10" />;
        }
        if (parte.type === "dynamic-tool" || parte.type.startsWith("tool-")) {
          const p = parte as { type: string; toolName?: string; state: string };
          const herramienta = nombreHerramienta(p.toolName ?? p.type);
          if (p.state === "output-available" && (p.toolName ?? p.type).endsWith("proponer_hallazgo")) {
            return (
              <p key={clave} className="flex items-center gap-1.5 pl-10 text-sm font-medium text-primary-ink">
                <Sparkles className="size-3.5" aria-hidden /> Hallazgo propuesto. Queda para que la jefa de obra lo apruebe.
              </p>
            );
          }
          if (p.state === "output-available") {
            return (
              <p key={clave} className="flex items-center gap-1.5 pl-10 text-sm text-muted-foreground">
                <Check className="size-3.5" aria-hidden /> Listo: {herramienta}
              </p>
            );
          }
          if (p.state === "output-error" || p.state === "output-denied") {
            return (
              <p key={clave} className="pl-10 text-sm text-muted-foreground">
                No se pudo: {herramienta}
              </p>
            );
          }
          return (
            <div key={clave} className="pl-10">
              <AgentePensando texto={`Usando ${herramienta}…`} />
            </div>
          );
        }
        return null;
      })}
    </div>
  );
}
