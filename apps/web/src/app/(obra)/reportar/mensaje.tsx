"use client";

import { AgentePensando, buttonVariants, HallazgoCard, MensajeChat } from "@trenoma/ui";
import { Check, FileText, MapPin, Sparkles } from "lucide-react";
import Link from "next/link";
import { archivosDeRespuesta, sinMarkdown } from "@/lib/chat/archivos";
import { fotoDe, textoDe, type MensajeObra } from "@/lib/chat/mensajes";
import { vistaDeHallazgo } from "@/lib/chat/vista";
import { etiquetaZona } from "@/lib/chat/zona";
import { urlAprobar } from "@/lib/enlaces";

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
  buscar_archivos: "buscar en los archivos",
  ver_trabajos: "ver qué tiene cada persona",
  avisar_trabajos: "repartir y avisar el trabajo",
  proponer_hallazgo: "proponer el hallazgo",
  pedir_zona: "mostrar el plano",
};

/** Lo que se ve mientras la herramienta trabaja: en gerundio, que «Usando ubicar…» no suena a español. */
const TRABAJANDO: Record<string, string> = {
  buscar_recintos: "Ubicando en el plano",
  buscar_partidas: "Buscando la partida",
  ver_cuadrillas: "Revisando las cuadrillas",
  ver_hallazgos: "Revisando hallazgos anteriores",
  ver_soluciones: "Viendo cómo se resuelve",
  ver_hallazgo: "Leyendo el hallazgo",
  contar_hallazgos: "Contando hallazgos",
  ver_registro: "Revisando el registro",
  ver_obra: "Revisando la obra",
  buscar_archivos: "Buscando en los archivos",
  ver_trabajos: "Viendo qué tiene cada persona",
  avisar_trabajos: "Repartiendo y avisando el trabajo",
  proponer_hallazgo: "Proponiendo el hallazgo",
  pedir_zona: "Buscando el plano",
};

/** Nombre legible de una herramienta: el de la tabla, o "clasificar_foto" → "clasificar foto". */
const nombreHerramienta = (tipo: string) => {
  const id = tipo.replace(/^tool-/, "");
  return HERRAMIENTAS[id] ?? id.replaceAll("_", " ");
};

interface ParteHerramienta {
  type: string;
  toolName?: string;
  state: string;
  output?: unknown;
}

/** Los archivos que encontró el agente, debajo de su respuesta. */
function Archivos({ mensaje }: { mensaje: MensajeObra }) {
  const busquedas = (mensaje.parts as ParteHerramienta[]).filter((p) => (p.toolName ?? p.type).endsWith("buscar_archivos") && p.state === "output-available");
  const lista = archivosDeRespuesta(busquedas.map((p) => p.output), textoDe(mensaje));
  if (lista.length === 0) return null;
  return (
    <ul aria-label="Archivos encontrados" className="flex flex-col gap-2 pl-10">
      {lista.map((a) => (
        <li key={a.enlace}>
          <Link href={a.enlace} className={buttonVariants({ variant: "secondary", className: "h-auto min-h-11 w-full justify-start py-2 text-left whitespace-normal" })}>
            <FileText aria-hidden />
            <span className="flex min-w-0 flex-col">
              <span className="break-words">{a.nombre}</span>
              <span className="text-sm font-normal text-muted-foreground">{a.carpeta}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

interface MensajeProps {
  mensaje: MensajeObra;
  nombre: string;
  /** Foto que mandó el capataz justo antes: el agente real devuelve el hallazgo sin `foto_url`. */
  fotoPrevia?: string;
  /** Quien puede decidir (jefa de obra) ve el enlace a Aprobar con ese hallazgo abierto. */
  puedeDecidir?: boolean;
  obraId?: string | null;
}

/** Un mensaje del chat: burbuja del capataz o respuesta del agente con sus herramientas y propuestas. */
export function Mensaje({ mensaje, nombre, fotoPrevia, puedeDecidir = false, obraId = null }: MensajeProps) {
  if (mensaje.role === "user") {
    const texto = textoDe(mensaje);
    return (
      <MensajeChat autor="persona" nombre={nombre} fotoUrl={fotoDe(mensaje)?.url}>
        {texto && <p className="whitespace-pre-wrap">{texto}</p>}
        {mensaje.metadata?.zona && (
          <p className="dato mt-1 flex items-center gap-1.5 text-sm">
            <MapPin className="size-4 shrink-0" aria-hidden />
            <span className="sr-only">Marcado en el plano: </span>
            {etiquetaZona(mensaje.metadata.zona)}
          </p>
        )}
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
              <p className="whitespace-pre-wrap">{sinMarkdown(parte.text)}</p>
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
          const vista = vistaDeHallazgo(parte.data);
          return (
            <div key={clave} className="ml-10 flex flex-col gap-2">
              <HallazgoCard hallazgo={{ ...vista, fotoUrl: vista.fotoUrl ?? fotoPrevia }} />
              {puedeDecidir && parte.data.estado === "propuesto" && (
                <Link href={urlAprobar(obraId, parte.data.id)} className={buttonVariants({ variant: "secondary", className: "self-start" })}>
                  Revisar en Aprobar
                </Link>
              )}
            </div>
          );
        }
        if (parte.type === "dynamic-tool" || parte.type.startsWith("tool-")) {
          const p = parte as ParteHerramienta;
          const herramienta = nombreHerramienta(p.toolName ?? p.type);
          if (p.state === "output-available" && (p.toolName ?? p.type).endsWith("proponer_hallazgo")) {
            return (
              <p key={clave} className="flex items-center gap-1.5 pl-10 text-sm font-medium text-primary-ink">
                <Sparkles className="size-3.5" aria-hidden />{" "}
                {puedeDecidir ? "Hallazgo propuesto. Revísalo en Aprobar." : "Hallazgo propuesto. Queda para que la jefa de obra lo apruebe."}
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
              <AgentePensando texto={`${TRABAJANDO[(p.toolName ?? p.type).replace(/^tool-/, "")] ?? `Trabajando: ${herramienta}`}…`} />
            </div>
          );
        }
        return null;
      })}
      <Archivos mensaje={mensaje} />
    </div>
  );
}
