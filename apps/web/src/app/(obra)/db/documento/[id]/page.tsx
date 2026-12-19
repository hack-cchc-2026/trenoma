import { API, enlaceDocumento, rutaLegible, ubicarArchivo, type Documento, type SeccionDocumento } from "@trenoma/contracts";
import { Badge, buttonVariants, Card, SemaforoBadge } from "@trenoma/ui";
import { ArrowLeft, ClipboardCheck, Sparkles } from "lucide-react";
import Link from "next/link";
import { claveDeRuta } from "@/lib/archivos/reglas";
import { documentoDePantalla } from "@/lib/archivos/documento";
import { obraActual, obrasDeSesion } from "@/lib/obra";
import { exigirSeccion } from "@/lib/sesion";
import { Imprimir } from "./imprimir";

interface Props {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ obra?: string | string[] }>;
}

/** Documento del agente: la propuesta o el informe de un hallazgo, o el reporte de un día. Se imprime tal cual. */
export default async function PaginaDocumento({ params, searchParams }: Props) {
  const token = await exigirSeccion("/db");
  const [{ id }, { obra }] = await Promise.all([params, searchParams]);
  const [construccion, { empresa }] = await Promise.all([obraActual(obra), obrasDeSesion()]);
  const r = await documentoDePantalla(token, decodeURIComponent(id), construccion?.id ?? null);

  if ("error" in r) {
    return (
      <div className="flex flex-col items-start gap-4">
        <p role="alert" className="text-lg">
          {r.error}
        </p>
        <Link href="/db?carpeta=documentos/ia" className={buttonVariants({ variant: "secondary" })}>
          <ArrowLeft aria-hidden /> Ver documentos del agente
        </Link>
      </div>
    );
  }

  const d = r.documento;
  const ruta = ubicarArchivo({ origen: "ia", nombre: d.nombre, clase: d.clase });
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={`/db?carpeta=${claveDeRuta(ruta)}`} className={buttonVariants({ variant: "ghost" })}>
          <ArrowLeft aria-hidden /> {ruta.at(-1)!.nombre}
        </Link>
        <div className="flex flex-wrap gap-2">
          {d.es_propuesta && API.decidir.roles.includes(token.rol) && (
            <Link
              href={`/aprobar?${new URLSearchParams({ ver: d.id.replace(/^hallazgo-/, ""), obra: d.obra_id })}`}
              className={buttonVariants({ variant: "secondary" })}
            >
              <ClipboardCheck aria-hidden /> Decidir en Aprobar
            </Link>
          )}
          <Imprimir />
        </div>
      </div>

      <Card className="flex flex-col gap-6 p-5 md:p-8 print:border-0 print:p-0">
        <header className="flex flex-col gap-3 border-b border-border pb-5">
          <p className="rotulo text-muted-foreground">
            {[empresa, construccion?.nombre, rutaLegible(ruta)].filter(Boolean).join(" · ")}
          </p>
          <h2 className="text-3xl">{d.nombre}</h2>
          <div className="flex flex-wrap items-center gap-2">
            {d.prioridad && <SemaforoBadge prioridad={d.prioridad} size="md" />}
            {d.estado && <Badge variant="contorno">{d.estado}</Badge>}
          </div>
          {d.es_propuesta && (
            <p className="borde-propuesta flex items-center gap-2 rounded-md bg-primary-soft/60 p-3 text-primary-ink">
              <Sparkles className="size-5 shrink-0" aria-hidden />
              <span>
                <strong>Propuesta del agente.</strong> La jefa de obra todavía no decide: no es una instrucción de trabajo.
              </span>
            </p>
          )}
        </header>

        <Fotos documento={d} />
        {d.secciones.map((s) => (
          <Seccion key={s.titulo} seccion={s} obraId={d.obra_id} />
        ))}
        <p className="border-t border-border pt-4 text-sm text-muted-foreground">
          Lo arma el agente con lo que hay en la app en este momento. Si algo cambia en la obra, el documento cambia.
        </p>
      </Card>
    </div>
  );
}

function Fotos({ documento: d }: { documento: Documento }) {
  const fotos = [
    d.foto_url && { titulo: "Foto del reporte", url: d.foto_url },
    d.encargo_foto_id && { titulo: "Foto al terminar", url: `/reportar/encargo/${encodeURIComponent(d.encargo_foto_id)}` },
  ].filter((f) => !!f);
  if (fotos.length === 0) return null;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {fotos.map((f) => (
        <figure key={f.titulo} className="flex flex-col gap-1.5 break-inside-avoid">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={f.url} alt={f.titulo} className="max-h-96 w-full rounded-md border border-border bg-muted object-contain" />
          <figcaption className="text-sm text-muted-foreground">{f.titulo}</figcaption>
        </figure>
      ))}
    </div>
  );
}

function Seccion({ seccion: s, obraId }: { seccion: SeccionDocumento; obraId: string }) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-xl break-after-avoid">{s.titulo}</h3>
      {s.texto && <p className="max-w-prose whitespace-pre-line">{s.texto}</p>}
      {s.datos.length > 0 && (
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {s.datos.map((x) => (
            <div key={x.nombre} className="flex flex-col break-inside-avoid">
              <dt className="text-sm text-muted-foreground">{x.nombre}</dt>
              <dd className="font-semibold">{x.valor}</dd>
            </div>
          ))}
        </dl>
      )}
      {s.lista.length > 0 && (
        <ul className="divide-y divide-border border-y border-border">
          {s.lista.map((x, i) => (
            <li key={i} className="flex flex-col gap-1 py-3 break-inside-avoid">
              <span className="flex flex-wrap items-center gap-2">
                {x.prioridad && <SemaforoBadge prioridad={x.prioridad} />}
                {x.documento_id ? (
                  <Link href={enlaceDocumento(x.documento_id, obraId)} className="inline-flex min-h-11 items-center font-semibold text-primary-ink underline underline-offset-4 print:min-h-0">
                    {x.texto}
                  </Link>
                ) : (
                  <span className="font-semibold">{x.texto}</span>
                )}
              </span>
              {x.detalle && <span className="text-sm text-muted-foreground">{x.detalle}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
