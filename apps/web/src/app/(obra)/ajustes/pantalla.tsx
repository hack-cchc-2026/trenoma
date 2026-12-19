"use client";

import type { ConfigIA, ProveedorIA, PruebaIA } from "@trenoma/contracts";
import { Badge, Button, cn, Field, Input } from "@trenoma/ui";
import { PlugZap, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { SIN_RED_IA } from "@/lib/ia/api";
import { cambiarProveedor, entradaDe, formularioDe, mantieneLlave, ORDEN_PROVEEDORES, PROVEEDORES, type Formulario } from "@/lib/ia/formulario";
import type { AjustesIA } from "@/lib/ia/servidor";
import { cuandoLegible } from "@/lib/registro/cuando";
import { guardar, probar, restaurar } from "./acciones";

type Aviso = { ok: boolean; mensaje: string };

function origenLegible(config: ConfigIA): string {
  if (config.origen === "sin_configurar") return "Sin modelo: el agente no responde hasta que elijas uno.";
  if (config.origen === "env") return "Es el modelo por defecto del servidor.";
  const quien = config.actualizado_por?.nombre ?? "Alguien";
  return config.actualizado_en ? `Lo eligió ${quien}, ${cuandoLegible(config.actualizado_en, new Date()).toLowerCase()}.` : `Lo eligió ${quien}.`;
}

export function PantallaAjustes({ config: inicial, aviso, error }: AjustesIA) {
  const router = useRouter();
  const [config, setConfig] = useState(inicial);
  const [form, setForm] = useState<Formulario | null>(inicial && formularioDe(inicial));
  const [ocupado, iniciar] = useTransition();
  const [accion, setAccion] = useState<"guardar" | "probar" | "restaurar" | null>(null);
  const [resultado, setResultado] = useState<Aviso | null>(null);
  const [prueba, setPrueba] = useState<PruebaIA | null>(null);
  const [modelos, setModelos] = useState<string[]>([]);

  if (error || !config || !form) {
    return (
      <div className="flex flex-col items-start gap-4">
        <h2 className="text-xl">Modelo de IA</h2>
        <p role="alert">{error ?? "No se pudo leer el modelo de IA."}</p>
        <Button onClick={() => iniciar(() => router.refresh())} disabled={ocupado}>
          Reintentar
        </Button>
      </div>
    );
  }

  const meta = PROVEEDORES[form.proveedor];
  const guardada = mantieneLlave(form, config);
  const cambioServicio = config.tiene_llave && !guardada && !form.llave.trim() && !form.borrarLlave && meta.conLlave;

  const cambiar = (cambios: Partial<Formulario>) => {
    setForm({ ...form, ...cambios });
    setPrueba(null);
    setResultado(null);
  };

  function correr(que: "guardar" | "probar" | "restaurar") {
    setResultado(null);
    if (que !== "probar") setPrueba(null);
    const leida = entradaDe(form!);
    if (que !== "restaurar" && "error" in leida) {
      setResultado({ ok: false, mensaje: leida.error });
      return;
    }
    setAccion(que);
    iniciar(async () => {
      if (que === "probar" && "entrada" in leida) {
        const r = await probar(leida.entrada).catch(() => ({ ok: false as const, mensaje: SIN_RED_IA }));
        if ("herramientas" in r) {
          setPrueba(r);
          if (r.modelos.length) setModelos(r.modelos);
        } else setResultado(r);
      } else {
        const r = await (que === "guardar" && "entrada" in leida ? guardar(leida.entrada) : restaurar()).catch(() => ({
          ok: false as const,
          mensaje: SIN_RED_IA,
        }));
        setResultado({ ok: r.ok, mensaje: r.mensaje });
        if (r.ok) {
          setConfig(r.config);
          setForm(formularioDe(r.config));
        }
      }
      setAccion(null);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <header>
        <h2 className="text-xl">Modelo de IA</h2>
        <p className="mt-1">Qué modelo de IA usa el agente para leer las fotos y frases de terreno de tu empresa.</p>
        {aviso && <p className="mt-1 text-sm text-muted-foreground">{aviso}</p>}
      </header>

      <section className="rounded-lg border border-border bg-card p-4" aria-labelledby="en-uso">
        <h2 id="en-uso" className="rotulo mb-2">
          Modelo en uso
        </h2>
        {config.origen === "sin_configurar" ? (
          <p className="font-semibold">Ninguno</p>
        ) : (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-semibold">{PROVEEDORES[config.proveedor].nombre}</span>
            <span className="dato break-all">{config.modelo}</span>
            {config.url && <span className="dato break-all text-muted-foreground">{config.url}</span>}
            {config.tiene_llave && <Badge variant="contorno">Llave guardada</Badge>}
          </div>
        )}
        <p className="mt-2 text-sm text-muted-foreground">{origenLegible(config)}</p>
      </section>

      <form
        className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4"
        onSubmit={(e) => {
          e.preventDefault();
          correr("guardar");
        }}
      >
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-semibold">Proveedor</legend>
          <div className="grid gap-2 md:grid-cols-3">
            {ORDEN_PROVEEDORES.map((p: ProveedorIA) => {
              const activo = p === form.proveedor;
              return (
                <label
                  key={p}
                  className={cn(
                    "flex min-h-11 cursor-pointer flex-col gap-1 rounded-md border p-3 transition-colors has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/20",
                    activo ? "border-primary bg-primary-soft text-primary-ink" : "border-border bg-card hover:bg-muted",
                  )}
                >
                  <input
                    type="radio"
                    name="proveedor"
                    value={p}
                    checked={activo}
                    onChange={() => {
                      setForm(cambiarProveedor(form, p, config));
                      setPrueba(null);
                      setResultado(null);
                    }}
                    className="sr-only"
                    disabled={ocupado}
                  />
                  <span className="font-semibold">{PROVEEDORES[p].nombre}</span>
                  <span className="text-sm">{PROVEEDORES[p].descripcion}</span>
                </label>
              );
            })}
          </div>
        </fieldset>

        {form.proveedor !== "gateway" && (
          <Field
            label="URL base"
            ayuda={
              form.proveedor === "ollama"
                ? "Del PC donde corre Ollama, con el puerto 11434. Si está en otro PC, Ollama debe escuchar en 0.0.0.0."
                : "La que entrega el proveedor. Por ejemplo https://api.groq.com/openai/v1 o, para Gemini, https://generativelanguage.googleapis.com/v1beta/openai"
            }
          >
            {(props) => (
              <Input
                {...props}
                type="url"
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                className="dato"
                value={form.url}
                onChange={(e) => cambiar({ url: e.target.value })}
                placeholder={meta.url}
                disabled={ocupado}
                required
              />
            )}
          </Field>
        )}

        <Field
          label="Modelo"
          ayuda={
            form.proveedor === "ollama"
              ? "Debe ver fotos y usar herramientas. Descárgalo antes en ese PC con: ollama pull <modelo>"
              : form.proveedor === "gateway"
                ? "Como proveedor/modelo. Debe ver fotos y usar herramientas."
                : "Debe ver fotos y usar herramientas (tool calling)."
          }
        >
          {(props) => (
            <>
              <Input
                {...props}
                autoComplete="off"
                spellCheck={false}
                className="dato"
                list={modelos.length ? "modelos-ia" : undefined}
                value={form.modelo}
                onChange={(e) => cambiar({ modelo: e.target.value })}
                placeholder={meta.modelo}
                disabled={ocupado}
                required
              />
              {modelos.length > 0 && (
                <datalist id="modelos-ia">
                  {modelos.map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
              )}
            </>
          )}
        </Field>

        {meta.conLlave && (
          <Field
            label="Llave (API key)"
            ayuda={
              cambioServicio
                ? "Cambiaste el servicio: escribe la llave de nuevo. La guardada no se manda a otra dirección."
                : "Queda guardada en el servidor del agente y no se vuelve a mostrar."
            }
          >
            {(props) => (
              <Input
                {...props}
                type="password"
                autoComplete="off"
                spellCheck={false}
                value={form.llave}
                onChange={(e) => cambiar({ llave: e.target.value, borrarLlave: false })}
                placeholder={guardada ? "Guardada. Déjala en blanco para mantenerla" : form.proveedor === "openai" ? "sk-…" : ""}
                disabled={ocupado || form.borrarLlave}
              />
            )}
          </Field>
        )}

        {meta.conLlave && config.origen === "pantalla" && config.tiene_llave && form.proveedor === config.proveedor && (
          <label className="flex min-h-11 cursor-pointer items-center gap-3">
            <input
              type="checkbox"
              className="size-5 accent-primary"
              checked={form.borrarLlave}
              onChange={(e) => cambiar({ borrarLlave: e.target.checked, llave: "" })}
              disabled={ocupado}
            />
            Borrar la llave guardada
          </label>
        )}

        <div role="status" className="empty:hidden">
          {accion === "probar" && <p className="text-muted-foreground">Probando… si es Ollama, la primera vez puede tardar un minuto mientras carga el modelo.</p>}
          {prueba && (
            <div className={cn("rounded-md border px-3 py-2.5", prueba.ok ? "border-primary bg-primary-soft text-primary-ink" : "border-destructive text-destructive")}>
              <p>{prueba.mensaje}</p>
              {prueba.modelos.length > 0 && (
                <p className="mt-1 text-sm">
                  {prueba.modelos.length === 1 ? "1 modelo disponible" : `${prueba.modelos.length} modelos disponibles`}: elígelo en el campo Modelo.
                </p>
              )}
            </div>
          )}
          {resultado?.ok && <p className="rounded-md border border-primary bg-primary-soft px-3 py-2.5 text-primary-ink">{resultado.mensaje}</p>}
        </div>
        <div role="alert" className="empty:hidden">
          {resultado && !resultado.ok && <p className="rounded-md border border-destructive bg-card px-3 py-2.5 text-destructive">{resultado.mensaje}</p>}
        </div>

        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={ocupado}>
            {accion === "guardar" ? "Guardando…" : "Guardar"}
          </Button>
          <Button type="button" variant="secondary" onClick={() => correr("probar")} disabled={ocupado}>
            <PlugZap aria-hidden /> {accion === "probar" ? "Probando…" : "Probar conexión"}
          </Button>
          {config.origen === "pantalla" && (
            <Button type="button" variant="ghost" onClick={() => correr("restaurar")} disabled={ocupado}>
              <RotateCcw aria-hidden /> Volver al modelo por defecto
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}
