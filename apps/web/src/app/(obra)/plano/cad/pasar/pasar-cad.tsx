"use client";

import { destinosCapasCad, type DestinoCapaCad, type DibujoCad } from "@trenoma/contracts";
import { Button, buttonVariants, Card, Field, Input } from "@trenoma/ui";
import { capa as color } from "@trenoma/ui/tokens";
import { ArrowRight, PencilRuler } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { VisorCad } from "@/components/cad/visor-cad";
import { pasarPlanoCad } from "../acciones";

const DESTINOS: { id: DestinoCapaCad; etiqueta: string }[] = [
  { id: "arquitectura", etiqueta: "Muros y arquitectura" },
  { id: "estructura", etiqueta: "Estructura (pilares, vigas)" },
  { id: "sanitaria", etiqueta: "Sanitaria (cañerías)" },
  { id: "electrica", etiqueta: "Eléctrica (canales)" },
  { id: "clima", etiqueta: "Clima (ductos)" },
  { id: "gas", etiqueta: "Gas (cañerías y artefactos)" },
  { id: "recintos", etiqueta: "Recintos (piezas cerradas)" },
  { id: "omitir", etiqueta: "No usar" },
];
const muestra = (d: DestinoCapaCad) => (d === "omitir" ? null : d === "recintos" ? color.recinto : color[d]);

type Resultado = Awaited<ReturnType<typeof pasarPlanoCad>>;

/** 3.23 · Elegir a qué capa del plano va cada capa del CAD, el piso, y pasarlo. */
export function PasarCad({ dibujo, obraId, puede }: { dibujo: DibujoCad; obraId: string; puede: boolean }) {
  const [capas, setCapas] = useState<Record<string, DestinoCapaCad>>(() => destinosCapasCad(dibujo.capas.map((c) => c.nombre)));
  const [nivel, setNivel] = useState("1");
  const [altura, setAltura] = useState("2,4");
  const [reemplazar, setReemplazar] = useState(false);
  const [separar, setSeparar] = useState(true);
  const [escala, setEscala] = useState("auto");
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [pasando, iniciar] = useTransition();

  const pasar = () =>
    iniciar(async () => {
      const n = Number.parseInt(nivel, 10);
      const h = Number.parseFloat(altura.replace(",", "."));
      if (!Number.isFinite(n) || n === 0 || !Number.isFinite(h) || h <= 0) {
        setResultado({ error: "Revisa el piso (1 = planta baja, -1 = subterráneo) y la altura en metros." });
        return;
      }
      // Si la acción se corta (servicio ocupado, Nginx), se avisa aquí: así no se pierden las capas elegidas.
      try {
        setResultado(await pasarPlanoCad(obraId, dibujo.id, { nivel: n, altura: h, reemplazar, separar_plantas: separar, capas, ...(escala !== "auto" ? { escala: Number(escala) } : {}) }));
      } catch {
        setResultado({ error: "No se pudo pasar el plano: el servicio de planos no respondió a tiempo. Vuelve a intentar, o prueba sin separar plantas." });
      }
    });

  const conteo = (nombre: string) => dibujo.capas.find((c) => c.nombre === nombre)?.trazos.length ?? 0;

  return (
    <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1fr)_24rem]">
      <div className="flex min-h-0 flex-col gap-2">
        <h2 className="truncate text-xl" title={dibujo.nombre}>
          {dibujo.nombre}
        </h2>
        <VisorCad dibujo={dibujo} className="min-h-[420px] flex-1" />
      </div>
      <aside className="flex flex-col gap-3">
        <Card className="flex flex-col gap-3 p-3">
          <h2 className="text-lg">Capas del dibujo</h2>
          <p className="text-sm text-muted-foreground">Te propongo una capa por el nombre. Cámbiala si no calza.</p>
          <ul className="flex max-h-[45vh] flex-col gap-2 overflow-y-auto">
            {dibujo.capas.map((c) => {
              const d = capas[c.nombre]!;
              const tono = muestra(d);
              return (
                <li key={c.nombre} className="flex flex-col gap-1">
                  <label htmlFor={`capa-${c.nombre}`} className="flex items-center gap-2 text-sm font-semibold">
                    <span aria-hidden className="inline-block size-3 shrink-0 rounded-sm border border-border-strong" style={tono ? { background: tono } : undefined} />
                    <span className="dato min-w-0 flex-1 truncate">{c.nombre}</span>
                    <span className="dato text-xs font-normal text-muted-foreground">{conteo(c.nombre)} trazos</span>
                  </label>
                  <select
                    id={`capa-${c.nombre}`}
                    className="min-h-11 rounded-md border border-border bg-background px-3 text-base"
                    value={d}
                    onChange={(e) => setCapas((m) => ({ ...m, [c.nombre]: e.target.value as DestinoCapaCad }))}
                  >
                    {DESTINOS.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.etiqueta}
                      </option>
                    ))}
                  </select>
                </li>
              );
            })}
          </ul>
        </Card>
        <Card className="flex flex-col gap-3 p-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Piso" ayuda={separar ? "1 = planta baja; con varias plantas, el de la primera" : "1 = planta baja"}>
              {(p) => <Input {...p} inputMode="numeric" value={nivel} onChange={(e) => setNivel(e.target.value)} className="dato" />}
            </Field>
            <Field label="Altura (m)" ayuda="Piso a cielo">
              {(p) => <Input {...p} inputMode="decimal" value={altura} onChange={(e) => setAltura(e.target.value)} className="dato" />}
            </Field>
          </div>
          <label className="flex flex-col gap-1 text-sm font-semibold">
            Unidades del dibujo
            <select className="min-h-11 rounded-md border border-border bg-background px-3 text-base font-normal" value={escala} onChange={(e) => setEscala(e.target.value)}>
              <option value="auto">{dibujo.en_metros ? `Lo que dice el archivo (${dibujo.unidades}), si calza` : "Adivinar por el tamaño"}</option>
              <option value="1">Metros</option>
              <option value="0.01">Centímetros</option>
              <option value="0.001">Milímetros</option>
            </select>
            <span className="font-normal text-muted-foreground">Algunos archivos dicen mm y están dibujados en metros: si el plano queda chico o gigante, elige la unidad aquí.</span>
          </label>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" className="size-5" checked={separar} onChange={(e) => setSeparar(e.target.checked)} />
            Si el dibujo trae varias plantas lado a lado, pasar cada una a su piso (la de la izquierda abajo)
          </label>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" className="size-5" checked={reemplazar} onChange={(e) => setReemplazar(e.target.checked)} />
            Borrar los otros pisos del plano (si no, este piso se agrega o reemplaza al mismo número)
          </label>
          <Button onClick={pasar} disabled={pasando || !puede}>
            <ArrowRight aria-hidden /> {pasando ? "Pasando al plano…" : "Pasar al plano"}
          </Button>
          {!puede && <p className="text-sm text-muted-foreground">Para pasarlo, la app tiene que estar conectada al servicio de planos.</p>}
          <div role="status" aria-live="polite">
            {resultado && "error" in resultado && <p className="text-sm text-destructive">{resultado.error}</p>}
            {resultado && "ok" in resultado && (
              <div className="flex flex-col gap-2 text-sm">
                <p className="font-semibold">
                  Listo: {resultado.recintos} recintos y {resultado.elementos} muros e instalaciones{" "}
                  {resultado.pisos.length > 1 ? `en los pisos ${resultado.pisos.join(", ").replace(/, (\d+)$/, " y $1")}` : `en el piso ${resultado.pisos[0] ?? nivel}`}.
                </p>
                {resultado.avisos.map((a) => (
                  <p key={a}>{a}</p>
                ))}
                <div className="flex flex-wrap gap-2">
                  <Link href={`/plano?obra=${encodeURIComponent(obraId)}`} className={buttonVariants({ variant: "secondary", size: "md" })}>
                    Ver en plano
                  </Link>
                  <Link href={`/plano/editar?obra=${encodeURIComponent(obraId)}`} className={buttonVariants({ variant: "ghost", size: "md" })}>
                    <PencilRuler aria-hidden /> Editar plano
                  </Link>
                </div>
              </div>
            )}
          </div>
        </Card>
      </aside>
    </div>
  );
}
