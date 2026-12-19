"use client";

import type { EstadoWhatsApp, NumeroWhatsApp } from "@trenoma/contracts";
import { Badge, Button, Field, Input, ROL } from "@trenoma/ui";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { celularLegible, SIN_RED_WHATSAPP } from "@/lib/whatsapp/api";
import type { AjustesWhatsApp } from "@/lib/whatsapp/servidor";
import { guardarWhatsApp } from "./acciones-whatsapp";
import { VincularWhatsApp } from "./vinculo-whatsapp";

type Aviso = { ok: boolean; mensaje: string; de: string };

/** Formulario de un número: el propio o, para la jefa de obra, el de alguien de su equipo. */
function EditarNumero({
  numero,
  propio,
  principal,
  ocupado,
  alGuardar,
  alCancelar,
}: {
  numero: NumeroWhatsApp;
  propio: boolean;
  principal: boolean;
  ocupado: boolean;
  alGuardar: (telefono: string | null) => void;
  alCancelar?: () => void;
}) {
  const [valor, setValor] = useState(celularLegible(numero.telefono));
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        alGuardar(valor.trim() || null);
      }}
    >
      <Field label={propio ? "Tu WhatsApp" : `WhatsApp de ${numero.usuario.nombre}`} ayuda="Celular de Chile, con o sin +56.">
        {(props) => (
          <Input
            {...props}
            type="tel"
            inputMode="tel"
            autoComplete={propio ? "tel" : "off"}
            className="dato"
            value={valor}
            onChange={(e) => setValor(e.target.value)}
            placeholder="+56 9 1234 5678"
            disabled={ocupado}
          />
        )}
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant={principal ? "primary" : "secondary"} disabled={ocupado}>
          {ocupado ? "Guardando…" : "Guardar número"}
        </Button>
        {numero.telefono && (
          <Button type="button" variant="ghost" onClick={() => alGuardar(null)} disabled={ocupado}>
            Borrar número
          </Button>
        )}
        {alCancelar && (
          <Button type="button" variant="ghost" onClick={alCancelar} disabled={ocupado}>
            Cancelar
          </Button>
        )}
      </div>
    </form>
  );
}

/** Ajustes · WhatsApp: cada persona registra su número para reportar por WhatsApp; la jefa ve el de su equipo. */
export function SeccionWhatsApp({ disponible, estado: inicial, vinculo, aviso, error, principal }: AjustesWhatsApp & { principal: boolean }) {
  const router = useRouter();
  const [estado, setEstado] = useState(inicial);
  const [editando, setEditando] = useState<string | null>(null);
  const [resultado, setResultado] = useState<Aviso | null>(null);
  const [ocupado, iniciar] = useTransition();

  if (!disponible) {
    return (
      <section className="rounded-lg border border-border bg-card p-4" aria-labelledby="whatsapp">
        <h2 id="whatsapp" className="text-xl">
          WhatsApp
        </h2>
        <p className="mt-2">Reportar por WhatsApp todavía no está disponible en este sitio. Por ahora, los reportes se hacen en la app.</p>
      </section>
    );
  }

  if (error || !estado) {
    return (
      <section className="rounded-lg border border-border bg-card p-4" aria-labelledby="whatsapp">
        <h2 id="whatsapp" className="text-xl">
          WhatsApp
        </h2>
        <p role="alert" className="mt-2">
          {error ?? "No se pudo leer tu WhatsApp."}
        </p>
        <Button className="mt-3" variant="secondary" onClick={() => iniciar(() => router.refresh())} disabled={ocupado}>
          Reintentar
        </Button>
      </section>
    );
  }

  function guardar(numero: NumeroWhatsApp, telefono: string | null) {
    setResultado(null);
    const propio = numero.usuario.id === estado!.mio.usuario.id;
    iniciar(async () => {
      const r = await guardarWhatsApp({ ...(propio ? {} : { usuario_id: numero.usuario.id }), telefono }).catch(() => ({
        ok: false as const,
        mensaje: SIN_RED_WHATSAPP,
      }));
      setResultado({ ok: r.ok, mensaje: r.mensaje, de: numero.usuario.id });
      if (r.ok) {
        setEstado(r.estado);
        setEditando(null);
      }
    });
  }

  const avisoDe = (id: string) =>
    resultado?.de === id && (
      <p
        role={resultado.ok ? "status" : "alert"}
        className={resultado.ok ? "rounded-md border border-primary bg-primary-soft px-3 py-2.5 text-primary-ink" : "rounded-md border border-destructive bg-card px-3 py-2.5 text-destructive"}
      >
        {resultado.mensaje}
      </p>
    );

  const { mio } = estado;
  return (
    <section className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4" aria-labelledby="whatsapp">
      <div>
        <h2 id="whatsapp" className="text-xl">
          WhatsApp
        </h2>
        <p className="mt-1">
          {estado.conectado && estado.numero_agente ? (
            <>
              Para reportar por WhatsApp, escríbele una foto y una frase al <span className="dato">{celularLegible(estado.numero_agente)}</span> desde
              tu número.
            </>
          ) : (
            vinculo
              ? "Vincula el número de la empresa y registra el tuyo. El agente atiende solo a los números registrados."
              : "Tu empresa todavía no tiene su WhatsApp conectado. Puedes dejar registrado tu número desde ya."
          )}
        </p>
        {aviso && <p className="mt-1 text-sm text-muted-foreground">{aviso}</p>}
      </div>

      {vinculo && (
        <VincularWhatsApp
          inicial={vinculo}
          alCambiar={(v) => setEstado((e) => e && { ...e, conectado: v.estado === "conectado", numero_agente: v.numero })}
        />
      )}

      {mio.fijo ? (
        <p>
          Tu WhatsApp: <span className="dato">{celularLegible(mio.telefono)}</span> <Badge variant="contorno">Fijo en el servidor</Badge>
        </p>
      ) : (
        <EditarNumero key={mio.telefono ?? "sin"} numero={mio} propio principal={principal} ocupado={ocupado} alGuardar={(t) => guardar(mio, t)} />
      )}
      {avisoDe(mio.usuario.id)}

      {estado.equipo?.some((n) => n.usuario.id !== mio.usuario.id) && (
        <div className="flex flex-col gap-2">
          <h3 className="rotulo">Tu equipo</h3>
          <ul className="flex flex-col divide-y divide-border rounded-md border border-border">
            {estado.equipo
              .filter((n) => n.usuario.id !== mio.usuario.id)
              .map((n) => (
                <li key={n.usuario.id} className="flex flex-col gap-3 p-3">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-semibold">{n.usuario.nombre}</span>
                    <span className="text-sm text-muted-foreground">{ROL[n.rol]}</span>
                    <span className="dato ml-auto">{n.telefono ? celularLegible(n.telefono) : "Sin WhatsApp"}</span>
                    {n.fijo ? (
                      <Badge variant="contorno">Fijo en el servidor</Badge>
                    ) : (
                      editando !== n.usuario.id && (
                        <Button size="md" variant="ghost" onClick={() => (setEditando(n.usuario.id), setResultado(null))} disabled={ocupado}>
                          Cambiar
                        </Button>
                      )
                    )}
                  </div>
                  {editando === n.usuario.id && (
                    <EditarNumero numero={n} propio={false} principal={false} ocupado={ocupado} alGuardar={(t) => guardar(n, t)} alCancelar={() => setEditando(null)} />
                  )}
                  {avisoDe(n.usuario.id)}
                </li>
              ))}
          </ul>
        </div>
      )}
    </section>
  );
}
